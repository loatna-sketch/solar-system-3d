import type { BodyData } from '../data/bodies';
import { AU_KM, heliocentricPosition, type Vec3 } from './kepler';
import { heliocentricPositions } from './system';
import { dateToJd } from './time';

/**
 * Ereignissuche aus dem Modell (ADR 0007, M10.6): Finsternisse mit Typ, Oppositionen, Konjunktionen.
 * Geozentrisch, ohne Lichtlaufzeit, Erde als Kugel. Zeit TT ≈ UT wie im übrigen Modell.
 */

export type EclipseType = 'total' | 'annular' | 'partial' | 'penumbral';
export type EventKind = 'solar-eclipse' | 'lunar-eclipse' | 'opposition' | 'conjunction';

export interface SkyEvent {
  kind: EventKind;
  /** nur bei Finsternissen: Sonne total/annular/partial, Mond total/partial/penumbral */
  type?: EclipseType;
  /** Zeitpunkt (Julianisches Datum): Maximum der Finsternis, Opposition, geringster Abstand der Konjunktion */
  jd: number;
  /** Beteiligte Körper: Sonne+Mond bzw. Erde+Mond, Planet, Planetenpaar */
  bodies: string[];
  /**
   * Geozentrischer Winkelabstand in Grad zum Zeitpunkt: Sonne–Mond (Sonnenfinsternis), Mond–Gegensonne (Mondfinsternis),
   * Planet–Gegensonne (Opposition), Planet–Planet (Konjunktion)
   */
  sepDeg: number;
}

/** Modellbereich der Kepler-Elemente (JPL-Tabelle): 1800-01-01 bis 2051-01-01 (exklusiv) */
export const EVENTS_MIN_JD = dateToJd(new Date(Date.UTC(1800, 0, 1)));
export const EVENTS_MAX_JD = dateToJd(new Date(Date.UTC(2051, 0, 1)));

const R_SUN_KM = 696_000;
const R_MOON_KM = 1737.4;
const R_EARTH_KM = 6378.1;
/** Vergrößerung des Kernschattens durch die Atmosphäre (ADR 0007: +2 %) */
const UMBRA_ATMOSPHERE = 1.02;
/**
 * Vergrößerung des Halbschattens, gegen `astronomy-engine` 1950–2050 kalibriert: 1,00–1,005 verliert flache Halbschattenfinsternisse (z. B. 2027-07-18),
 * ≥ 1,015 liefert eine zusätzliche (2016-08-18); 1,01 trifft alle 228. Weicht von den 2 % des ADR ab (Messung im PR).
 */
const PENUMBRA_ATMOSPHERE = 1.01;
const TOL_DAYS = 1 / 1440; // 1 min
const STEP_DAYS = 0.5;
const OPPOSITION_PLANETS = ['mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
const CONJUNCTION_PLANETS = ['mercury', 'venus', 'mars', 'jupiter', 'saturn'];
const CONJUNCTION_MAX_DEG = 1.0;
const MIN_ELONGATION_DEG = 10;

const TWO_PI = 2 * Math.PI;
const DEG = Math.PI / 180;
const GOLD = (Math.sqrt(5) - 1) / 2;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const norm = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec3): Vec3 => scale(a, 1 / norm(a));
const sepDegOf = (a: Vec3, b: Vec3) => Math.atan2(norm(cross(a, b)), dot(a, b)) / DEG;
/** Winkel auf [−π, π) */
const wrap = (x: number) => x - TWO_PI * Math.floor((x + Math.PI) / TWO_PI);
const lonOf = (v: Vec3) => Math.atan2(v[1], v[0]);

/** Minimum einer unimodalen Funktion auf [a, b] per golden section, bis das Intervall < tol ist */
function goldenMin(f: (t: number) => number, a: number, b: number, tol = TOL_DAYS): number {
  let c = b - GOLD * (b - a);
  let d = a + GOLD * (b - a);
  let fc = f(c);
  let fd = f(d);
  while (b - a > tol) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - GOLD * (b - a);
      fc = f(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + GOLD * (b - a);
      fd = f(d);
    }
  }
  return (a + b) / 2;
}

/** Nullstelle eines Vorzeichenwechsels auf [a, b] per Bisektion (f(a) < 0 ≤ f(b) oder umgekehrt) */
function bisect(f: (t: number) => number, a: number, b: number, tol = TOL_DAYS): number {
  const fa = f(a);
  while (b - a > tol) {
    const m = (a + b) / 2;
    if (f(m) < 0 === fa < 0) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

interface Ctx {
  /** Erde + Mond für `heliocentricPositions` (mit Baryzentrum-Korrektur) */
  pair: BodyData[];
  planets: Map<string, BodyData>;
  out: Map<string, Vec3>;
}

function makeCtx(bodies: readonly BodyData[]): Ctx | null {
  const byId = new Map(bodies.map((b) => [b.id, b]));
  const earth = byId.get('earth');
  const moon = byId.get('moon');
  if (!earth || !moon) return null;
  const planets = new Map<string, BodyData>();
  for (const id of new Set([...OPPOSITION_PLANETS, ...CONJUNCTION_PLANETS])) {
    const b = byId.get(id);
    if (!b?.orbit) return null;
    planets.set(id, b);
  }
  return { pair: [earth, moon], planets, out: new Map() };
}

/** Heliozentrische Erde (AU) */
function earthAt(ctx: Ctx, jd: number): Vec3 {
  return [...heliocentricPositions(ctx.pair, jd, ctx.out).get('earth')!] as Vec3;
}

/** Geozentrischer Vektor in AU */
function planetGeo(ctx: Ctx, id: string, jd: number, earth: Vec3): Vec3 {
  return sub(heliocentricPosition(ctx.planets.get(id)!.orbit!, jd), earth);
}

/** Geozentrische Sonne und Mond in km */
function sunMoonKm(ctx: Ctx, jd: number): { sun: Vec3; moon: Vec3 } {
  const pos = heliocentricPositions(ctx.pair, jd, ctx.out);
  const e = pos.get('earth')!;
  const m = pos.get('moon')!;
  return { sun: scale([-e[0], -e[1], -e[2]], AU_KM), moon: scale(sub(m, e), AU_KM) };
}

/** Geometrie des Mondschattens: Abstand der Erdmitte von der Achse Sonne–Mond (km) und Achsenposition der Erdmitte hinter dem Mond */
function solarGeometry(sun: Vec3, moon: Vec3) {
  const toMoon = sub(moon, sun);
  const D = norm(toMoon);
  const u = scale(toMoon, 1 / D);
  const delta = norm(cross(sun, u));
  /** Abstand hinter dem Mond entlang der Achse bis zur Ebene der Erdmitte */
  const zc = -dot(moon, u);
  return { D, delta, zc };
}

function solarType(sun: Vec3, moon: Vec3): EclipseType | null {
  const { D, delta, zc } = solarGeometry(sun, moon);
  const penumbra = R_MOON_KM + (zc * (R_SUN_KM + R_MOON_KM)) / D;
  if (delta >= R_EARTH_KM + penumbra) return null;
  if (delta >= R_EARTH_KM) return 'partial';
  // Zentral: Kernschattenspitze liegt L hinter dem Mond; die Achse trifft die Erdoberfläche bei zs
  const umbraLength = (D * R_MOON_KM) / (R_SUN_KM - R_MOON_KM);
  const zs = zc - Math.sqrt(R_EARTH_KM * R_EARTH_KM - delta * delta);
  return umbraLength > zs ? 'total' : 'annular';
}

/** Mondmitte zur Erdschattenachse (km), Achsenabstand z des Mondes hinter der Erde, Schattenradien am Mond */
function lunarGeometry(sun: Vec3, moon: Vec3) {
  const Dse = norm(sun);
  const axis = scale(sun, -1 / Dse); // von der Sonne durch die Erde
  const z = dot(moon, axis);
  const off = sub(moon, scale(axis, z));
  const umbra = UMBRA_ATMOSPHERE * (R_EARTH_KM - (z * (R_SUN_KM - R_EARTH_KM)) / Dse);
  const penumbra = PENUMBRA_ATMOSPHERE * (R_EARTH_KM + (z * (R_SUN_KM + R_EARTH_KM)) / Dse);
  return { d: norm(off), umbra, penumbra };
}

function lunarType(sun: Vec3, moon: Vec3): EclipseType | null {
  const { d, umbra, penumbra } = lunarGeometry(sun, moon);
  if (d + R_MOON_KM < umbra) return 'total';
  if (d - R_MOON_KM < umbra) return 'partial';
  if (d - R_MOON_KM < penumbra) return 'penumbral';
  return null;
}

function eclipses(ctx: Ctx, lo: number, hi: number, out: SkyEvent[]): void {
  const elong = (jd: number) => {
    const { sun, moon } = sunMoonKm(ctx, jd);
    return wrap(lonOf(moon) - lonOf(sun));
  };
  let prevT = lo;
  let prev = elong(prevT);
  for (let t = lo + STEP_DAYS; t <= hi + STEP_DAYS; t += STEP_DAYS) {
    const cur = elong(t);
    for (const solar of [true, false]) {
      // Neumond: Elongation 0° (− → +); Vollmond: ±180° (Sprung von +π nach −π, also Differenz zu π betrachten)
      const g0 = solar ? prev : wrap(prev - Math.PI);
      const g1 = solar ? cur : wrap(cur - Math.PI);
      if (!(g0 < 0 && g1 >= 0 && Math.abs(g0) < 1 && Math.abs(g1) < 1)) continue;
      const metric = (jd: number) => {
        const { sun, moon } = sunMoonKm(ctx, jd);
        return solar ? solarGeometry(sun, moon).delta : lunarGeometry(sun, moon).d;
      };
      const jd = goldenMin(metric, prevT - STEP_DAYS, t + STEP_DAYS);
      if (jd < lo || jd > hi) continue;
      const { sun, moon } = sunMoonKm(ctx, jd);
      const type = solar ? solarType(sun, moon) : lunarType(sun, moon);
      if (!type) continue;
      const sepDeg = solar ? sepDegOf(sun, moon) : sepDegOf(scale(sun, -1), moon);
      out.push(
        solar
          ? { kind: 'solar-eclipse', type, jd, bodies: ['sun', 'moon'], sepDeg }
          : { kind: 'lunar-eclipse', type, jd, bodies: ['earth', 'moon'], sepDeg },
      );
    }
    prevT = t;
    prev = cur;
  }
}

function oppositions(ctx: Ctx, lo: number, hi: number, out: SkyEvent[]): void {
  for (const id of OPPOSITION_PLANETS) {
    const f = (jd: number) => {
      const e = earthAt(ctx, jd);
      return wrap(lonOf(planetGeo(ctx, id, jd, e)) - lonOf(scale(e, -1)) - Math.PI);
    };
    let prevT = lo;
    let prev = f(prevT);
    for (let t = lo + 1; t <= hi + 1; t += 1) {
      const cur = f(t);
      if (prev < 0 !== cur < 0 && Math.abs(prev) < 1 && Math.abs(cur) < 1) {
        const jd = bisect(f, prevT, t);
        if (jd >= lo && jd <= hi) {
          const e = earthAt(ctx, jd);
          out.push({ kind: 'opposition', jd, bodies: [id], sepDeg: sepDegOf(planetGeo(ctx, id, jd, e), scale(e, 1)) });
        }
      }
      prevT = t;
      prev = cur;
    }
  }
}

function conjunctions(ctx: Ctx, lo: number, hi: number, out: SkyEvent[]): void {
  const ids = CONJUNCTION_PLANETS;
  const dirs = (jd: number) => {
    const e = earthAt(ctx, jd);
    return { sun: unit(scale(e, -1)), planets: ids.map((id) => unit(planetGeo(ctx, id, jd, e))) };
  };
  const pairSep = (jd: number, i: number, j: number) => {
    const d = dirs(jd).planets;
    return sepDegOf(d[i], d[j]);
  };
  const sample = (t: number) => {
    const d = dirs(t).planets;
    const seps: number[] = [];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) seps.push(sepDegOf(d[i], d[j]));
    return seps;
  };
  let t0 = lo - STEP_DAYS;
  let s0 = sample(t0);
  let t1 = lo;
  let s1 = sample(t1);
  for (let t2 = lo + STEP_DAYS; t2 <= hi + STEP_DAYS; t2 += STEP_DAYS) {
    const s2 = sample(t2);
    let k = 0;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++, k++) {
        // Lokales Minimum im Raster; die Rasterprobe kann bei ≤ 2°/d Relativbewegung um bis zu ≈ 0,5° vom wahren Minimum abweichen
        if (!(s1[k] <= s0[k] && s1[k] < s2[k] && s1[k] < CONJUNCTION_MAX_DEG + 1)) continue;
        const jd = goldenMin((x) => pairSep(x, i, j), t0, t2);
        if (jd < lo || jd > hi) continue;
        const d = dirs(jd);
        const sepDeg = sepDegOf(d.planets[i], d.planets[j]);
        if (sepDeg >= CONJUNCTION_MAX_DEG) continue;
        if (sepDegOf(d.planets[i], d.sun) < MIN_ELONGATION_DEG || sepDegOf(d.planets[j], d.sun) < MIN_ELONGATION_DEG) continue;
        out.push({ kind: 'conjunction', jd, bodies: [ids[i], ids[j]], sepDeg });
      }
    }
    t0 = t1;
    s0 = s1;
    t1 = t2;
    s1 = s2;
  }
}

/**
 * Alle Ereignisse zwischen `fromJd` und `toJd` (inkl.), sortiert nach `jd`. Außerhalb von 1800–2050 (Kepler-Elemente) wird abgeschnitten,
 * ein Fenster komplett außerhalb liefert eine leere Liste.
 */
export function findEvents(bodies: readonly BodyData[], fromJd: number, toJd: number): SkyEvent[] {
  const lo = Math.max(fromJd, EVENTS_MIN_JD);
  const hi = Math.min(toJd, EVENTS_MAX_JD - 1e-9);
  if (!(lo < hi)) return [];
  const ctx = makeCtx(bodies);
  if (!ctx) return [];
  const events: SkyEvent[] = [];
  eclipses(ctx, lo, hi, events);
  oppositions(ctx, lo, hi, events);
  conjunctions(ctx, lo, hi, events);
  return events.sort((a, b) => a.jd - b.jd);
}
