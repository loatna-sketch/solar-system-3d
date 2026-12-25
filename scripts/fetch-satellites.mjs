// Einmalig ausführen: node scripts/fetch-satellites.mjs   (ADR 0011, M14.1, M14.4, M14.8)
// (hinter einem HTTP-Proxy: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=<ca-bundle> voranstellen)
// Lädt die Bahnen der L2-Teleskope aus JPL Horizons (VECTORS, geozentrisch 500@399, ekliptikal J2000, AU, AU/d, TDB),
// Raster 1 h in den ersten 10 Tagen, danach 12 h, gierig dezimiert (kubische Hermite-Interpolation, ε = 2e-3 · Erdabstand)
// Für die Erdorbiter (ISS, Hubble, Chandra, TESS) statt einer Spur mittlere geozentrisch-äquatoriale Kepler-Elemente (ELEMENTS, REF_PLANE=FRAME, 1 d, zwei Jahre).
//  → public/data/satellites/index.json + <id>.json (nur Spuren) und die Fixture src/sim/__fixtures__/horizons-satellites.json.
// Die CI nutzt nur die committeten Dateien.
import { mkdirSync, writeFileSync } from 'node:fs';

const MIN_PER_DAY = 1440;
const MAX_ROWS = 20_000;
const AU_KM = 149_597_870.7;
/** Die ersten Tage nach dem Start: schneller, gekrümmter Abflug → 1-h-Raster */
const EARLY_DAYS = 10;

const SATELLITES = [
  { id: 'jwst', name: 'James Webb (JWST)', kind: 'telescope', horizons: '-170' },
  { id: 'euclid', name: 'Euclid', kind: 'telescope', horizons: '-680' },
  // Gaia wurde am 27.03.2025 abgeschaltet und driftet seither von L2 weg
  { id: 'gaia', name: 'Gaia', kind: 'telescope', horizons: '-139479', end: '2025-03-27' },
  { id: 'iss', name: 'ISS', kind: 'station', horizons: '-125544', elements: true },
  { id: 'hubble', name: 'Hubble', kind: 'telescope', horizons: '-48', elements: true },
  { id: 'chandra', name: 'Chandra', kind: 'telescope', horizons: '-151', elements: true },
  { id: 'tess', name: 'TESS', kind: 'telescope', horizons: '-95', elements: true },
];
/** Fit-Zeitraum der mittleren Elemente (Tage bis heute) und Ende ihrer Abdeckung */
const FIT_DAYS = 730;
const ELEMENTS_END = '2050-01-01';
/** Zeilen mit so weit vom Median abweichender Halbachse sind Horizons-Ausreißer (Knotenfit, Anschlusszeile) */
const OUTLIER_A = 0.05;

// ---- Horizons ----
const jdOf = (min) => min / MIN_PER_DAY;
async function horizons(params) {
  const all = {
    format: 'json', EPHEM_TYPE: 'VECTORS', CENTER: "'500@399'", REF_PLANE: 'ECLIPTIC', REF_SYSTEM: 'ICRF',
    OUT_UNITS: 'AU-D', VEC_TABLE: '2', CSV_FORMAT: 'YES', TIME_TYPE: 'TDB', ...params,
  };
  // `undefined` lässt einen Standard weg (ELEMENTS kennt VEC_TABLE und TIME_TYPE nicht)
  const p = new URLSearchParams(Object.entries(all).filter(([, v]) => v !== undefined));
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${p}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()).result;
    } catch (e) {
      if (attempt >= 3) throw e;
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
}
/** Zeilen zwischen $$SOE und $$EOE: { m (ganze Minuten seit JD 0), jd, r (AU), v (AU/d) } */
function parse(command, result) {
  const block = result.split('$$SOE')[1]?.split('$$EOE')[0];
  if (!block) throw new Error(`${command}: keine Daten\n${result.slice(0, 600)}`);
  return block.trim().split('\n').map((line) => {
    const f = line.split(',').map((s) => s.trim());
    const [x, y, z, vx, vy, vz] = f.slice(2, 8).map(Number);
    return { m: Math.round(Number(f[0]) * MIN_PER_DAY), jd: Number(f[0]), r: [x, y, z], v: [vx, vy, vz] };
  });
}
const query = async (command, startMin, stopMin, step) =>
  parse(command, await horizons({
    COMMAND: `'${command}'`, STEP_SIZE: `'${step}'`,
    START_TIME: `'JD ${jdOf(startMin).toFixed(8)}'`, STOP_TIME: `'JD ${jdOf(stopMin).toFixed(8)}'`,
  }));

/** Raster startMin, startMin + stepMin, … ≤ stopMin (in Teilanfragen) */
async function fetchGrid(command, startMin, stopMin, stepMin, step) {
  const rows = [];
  for (let a = startMin; a <= stopMin; a += MAX_ROWS * stepMin) {
    rows.push(...(await query(command, a, Math.min(stopMin, a + (MAX_ROWS - 1) * stepMin), step)));
  }
  return rows;
}
// m − 2 … m statt m … m + 1: am Datenende ist ein späterer Zeitpunkt ungültig
const fetchOne = async (command, m) => (await query(command, m - 2, m, '1 m')).find((p) => p.m === m);

const jdOfDate = (iso) => Date.parse(iso) / 86400000 + 2440587.5;
/** Abdeckung aus den Fehlermeldungen von Horizons: Beginn + 1 d, Ende auf die ganze Stunde (oder das feste `end`) */
async function coverage({ horizons: command, end }) {
  const range = (a, b) => horizons({ COMMAND: `'${command}'`, START_TIME: `'JD ${a}'`, STOP_TIME: `'JD ${b}'`, STEP_SIZE: "'1000 d'" });
  const stamp = (text, word) => {
    const m = text.match(new RegExp(`${word} A\\.D\\. (\\d{4})-(\\w{3})-(\\d\\d) (\\d\\d):(\\d\\d):(\\d\\d)`));
    if (!m) return null;
    const mon = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'].indexOf(m[2]);
    return Date.UTC(+m[1], mon, +m[3], +m[4], +m[5], +m[6]) / 86400000 + 2440587.5;
  };
  const first = stamp(await range(2400000.5, 2400010.5), 'prior to');
  if (first === null) throw new Error(`${command}: Datenbeginn nicht erkennbar`);
  const last = end ? jdOfDate(end) : stamp(await range(2461000.5, 2500000.5), 'after');
  if (last === null) throw new Error(`${command}: Datenende nicht erkennbar`);
  return { startMin: Math.ceil((first + 1) * 24) * 60, endMin: Math.floor(last * 24) * 60 };
}

// ---- Mittlere Elemente ----
/** Oskulierende Elemente (AU, Grad, Grad/d): JDTDB, Datum, EC, QR, IN, OM, W, Tp, N, MA, TA, A, … */
function parseElements(command, result) {
  const block = result.split('$$SOE')[1]?.split('$$EOE')[0];
  if (!block) throw new Error(`${command}: keine Daten\n${result.slice(0, 600)}`);
  return block.trim().split('\n').map((line) => {
    const f = line.split(',').map((s) => s.trim());
    return { jd: Number(f[0]), e: Number(f[2]), I: Number(f[4]), om: Number(f[5]), w: Number(f[6]), n: Number(f[8]), ma: Number(f[9]), a: Number(f[11]) };
  });
}
const elementsQuery = async (command, params) =>
  parseElements(command, await horizons({ EPHEM_TYPE: 'ELEMENTS', COMMAND: `'${command}'`, VEC_TABLE: undefined, TIME_TYPE: undefined, ...params }));

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** Ausgleichsgerade y = v0 + rate · x */
function fitLine(xs, ys) {
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  return [my - (num / den) * mx, num / den];
}
const mod360 = (x) => ((x % 360) + 360) % 360;
const centuries = (jd) => (jd - 2451545) / 36525;

/** Stetig entrollte Winkelfolge (Grad) */
function unwrap(xs) {
  let prev = xs[0];
  return xs.map((x) => (prev = x - 360 * Math.round((x - prev) / 360)));
}

/**
 * Mittlere Elemente (ADR 0011): a, e, I als Median, Knoten als Gerade. Ab e ≥ 0,01 bekommt auch das Perigäumsargument
 * eine Gerade (M14.8); darunter gilt e = 0 und ϖ = Ω.
 */
async function meanElements({ horizons: command }, today) {
  const rows = await elementsQuery(command, {
    REF_PLANE: 'FRAME', START_TIME: `'JD ${today - FIT_DAYS}'`, STOP_TIME: `'JD ${today}'`, STEP_SIZE: "'1 d'",
  });
  const a = median(rows.map((r) => r.a));
  const e = median(rows.map((r) => r.e));
  const eccentric = e >= 0.01;
  const good = rows.filter((r) => Math.abs(r.a / a - 1) <= OUTLIER_A);
  const T = good.map((r) => centuries(r.jd));
  const line = (key) => {
    const ys = unwrap(good.map((r) => r[key]));
    const [y0, rate] = fitLine(T, ys);
    return { y0, rate, maxRes: Math.max(...T.map((t, i) => Math.abs(ys[i] - y0 - rate * t))) };
  };
  const node = line('om');
  const peri = eccentric ? line('w') : { y0: 0, rate: 0, maxRes: 0 };
  let lRate = median(rows.map((r) => r.n)) * 36525;
  let l0;
  if (eccentric) {
    // Gerade durch L = ϖ (Ausgleich) + M aller Zeilen (M14.8): der Median von n trifft die mittlere Rate nicht, und eine
    // einzelne Zeile ist zu gestört (TESS liefe sonst um Median 93° falsch)
    const phase = good.map((r, i) => {
      const longPeriFit = node.y0 + peri.y0 + (node.rate + peri.rate) * T[i];
      return mod360(longPeriFit + r.ma - lRate * T[i]);
    });
    const [y0, rate] = fitLine(T, unwrap(phase));
    l0 = mod360(y0);
    lRate += rate;
  } else {
    // Kreisbahn: Anschluss an die letzte Zeile über die mittlere Länge
    const last = good[good.length - 1];
    l0 = mod360(last.om + last.w + last.ma - lRate * centuries(last.jd));
  }
  const longNode = [sig(mod360(node.y0)), sig(node.rate)];
  const longPeri = eccentric ? [sig(mod360(node.y0 + peri.y0)), sig(node.rate + peri.rate)] : longNode;
  console.log(
    `${command}: a = ${(a * AU_KM).toFixed(0)} km, e = ${e.toFixed(4)}, Knoten ${(node.rate / 36525).toFixed(3)}°/d (Rest ≤ ${node.maxRes.toFixed(1)}°)` +
      (eccentric ? `, Perigäumsargument ${(peri.rate / 36525).toFixed(3)}°/d (Rest ≤ ${peri.maxRes.toFixed(1)}°)` : '') +
      `, ${rows.length - good.length} Ausreißer`,
  );
  return {
    a: [sig(a), 0], e: [eccentric ? sig(e) : 0, 0], I: [sig(median(rows.map((r) => r.I))), 0],
    // Rate von L in Grad/Jahrhundert ≈ 2e8: nicht kürzen, sonst wandert der Ort
    L: [Number(l0.toFixed(6)), Number(lRate.toPrecision(12))],
    longPeri, longNode,
  };
}

/**
 * Fixture für die Phase L (ekliptikal J2000, AU): Kreisbahnen 0,1 d nach der Anschlusszeile, exzentrische (Gerade über den
 * Fit-Zeitraum) an 12 über ihn verteilten Zeitpunkten
 */
async function positionTruth({ horizons: command }, today, eccentric) {
  const times = eccentric ? Array.from({ length: 12 }, (_, k) => today - FIT_DAYS + ((k + 0.5) / 12) * FIT_DAYS + 17 / MIN_PER_DAY) : [today + 0.1];
  const rows = parse(command, await horizons({ COMMAND: `'${command}'`, TLIST_TYPE: 'JD', TLIST: times.map((t) => `'${t.toFixed(6)}'`).join(' ') }));
  return rows.map(({ jd, r }) => ({ jd, r }));
}

/** Fixture: 6 oskulierende Bahnnormalen (ekliptikal J2000) und a neben dem Tagesraster */
async function elementsTruth({ horizons: command }, today) {
  const times = Array.from({ length: 6 }, (_, k) => today - FIT_DAYS + ((k + 0.5) / 6) * FIT_DAYS + 17 / MIN_PER_DAY);
  const rows = await elementsQuery(command, { TLIST_TYPE: 'JD', TLIST: times.map((t) => `'${t.toFixed(6)}'`).join(' ') });
  const rad = Math.PI / 180;
  return rows.map((r) => ({
    jd: r.jd,
    normal: [Math.sin(r.I * rad) * Math.sin(r.om * rad), -Math.sin(r.I * rad) * Math.cos(r.om * rad), Math.cos(r.I * rad)].map(sig),
    a: sig(r.a),
  }));
}

// ---- Hermite / Dezimierung (wie fetch-spacecraft.mjs) ----
function hermite(t0, r0, v0, t1, r1, v1, t) {
  const h = t1 - t0;
  const s = (t - t0) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  return r0.map((_, k) => h00 * r0[k] + h10 * h * v0[k] + h01 * r1[k] + h11 * h * v1[k]);
}
/** rows: { t (JD), r, v }; eps(row) = zulässiger Positionsfehler am Punkt. Behält immer Anfang und Ende. */
function decimate(rows, eps) {
  const keep = [0];
  let i = 0;
  while (i < rows.length - 1) {
    let best = i + 1;
    for (let j = i + 2; j < rows.length; j++) {
      let ok = true;
      for (let k = i + 1; k < j && ok; k++) {
        const p = hermite(rows[i].t, rows[i].r, rows[i].v, rows[j].t, rows[j].r, rows[j].v, rows[k].t);
        ok = Math.hypot(p[0] - rows[k].r[0], p[1] - rows[k].r[1], p[2] - rows[k].r[2]) <= eps(rows[k]);
      }
      if (!ok) break;
      best = j;
    }
    keep.push(best);
    i = best;
  }
  return keep.map((k) => rows[k]);
}
const sig = (x) => Number(x.toPrecision(9));

// ---- Hauptlauf ----
const dir = new URL('../public/data/satellites/', import.meta.url);
mkdirSync(dir, { recursive: true });
const index = [];
const samples = [];
const orbits = [];
const phases = [];
const today = Math.floor(jdOfDate(new Date().toISOString().slice(0, 10)));
for (const sat of SATELLITES) {
  if (sat.elements) {
    // Nur den Beginn abfragen; das Ende der mittleren Elemente ist fest
    const { startMin } = await coverage({ ...sat, end: ELEMENTS_END });
    const elements = await meanElements(sat, today);
    const { id, name, kind } = sat;
    index.push({ id, name, kind, source: 'elements', horizons: sat.horizons, startJd: jdOf(startMin), endJd: jdOfDate(ELEMENTS_END), elements });
    for (const x of await elementsTruth(sat, today)) orbits.push({ id, ...x });
    for (const x of await positionTruth(sat, today, elements.e[0] > 0)) phases.push({ id, ...x });
    continue;
  }
  const { startMin, endMin } = await coverage(sat);
  const earlyEnd = Math.min(endMin, startMin + EARLY_DAYS * MIN_PER_DAY);
  const rows = await fetchGrid(sat.horizons, startMin, earlyEnd, 60, '1 h');
  rows.push(...(await fetchGrid(sat.horizons, earlyEnd + 720, endMin, 720, '12 h')));
  if (rows[rows.length - 1].m !== endMin) rows.push(await fetchOne(sat.horizons, endMin));
  const dec = decimate(rows.map((p) => ({ t: jdOf(p.m), r: p.r, v: p.v })), (p) => 2e-3 * Math.hypot(...p.r));

  const section = {
    frame: 'earth',
    t: dec.map((p) => Number(p.t.toFixed(6))),
    r: dec.flatMap((p) => p.r.map(sig)),
    v: dec.flatMap((p) => p.v.map(sig)),
  };
  const text = JSON.stringify({ id: sat.id, sections: [section] });
  writeFileSync(new URL(`${sat.id}.json`, dir), text);
  const { id, name, kind } = sat;
  index.push({ id, name, kind, source: 'track', horizons: sat.horizons, startJd: section.t[0], endJd: section.t[section.t.length - 1] });
  console.log(`${id}: JD ${section.t[0]}–${section.t[section.t.length - 1]}, ${rows.length} → ${dec.length} Punkte, ${text.length} Bytes`);

  // Fixture: 12 Zeitpunkte neben dem Raster (krumme Minute), 4 im 1-h-Abschnitt, 8 über den Rest verteilt
  const off = 17 / MIN_PER_DAY;
  const spread = (a, b, n) => Array.from({ length: n }, (_, k) => jdOf(a) + ((k + 0.5) / n) * (jdOf(b) - jdOf(a)) + off);
  const times = [...spread(startMin, earlyEnd, 4), ...spread(earlyEnd, endMin, 8)];
  const truth = parse(sat.horizons, await horizons({
    COMMAND: `'${sat.horizons}'`, TLIST_TYPE: 'JD', TLIST: times.map((t) => `'${t.toFixed(6)}'`).join(' '),
  }));
  for (const p of truth) samples.push({ id: sat.id, jd: p.jd, r: p.r });
}

writeFileSync(
  new URL('index.json', dir),
  JSON.stringify({ source: 'JPL Horizons (ssd.jpl.nasa.gov), geocentric; tracks: ecliptic J2000, AU, AU/d, TDB; elements: equatorial (ICRF), AU, deg, deg/century', fetched: new Date().toISOString().slice(0, 10), satellites: index }, null, 1) + '\n',
);
writeFileSync(
  new URL('../src/sim/__fixtures__/horizons-satellites.json', import.meta.url),
  `{"source": "JPL Horizons, geocentric, ecliptic J2000, AU, TDB; Zeitpunkte außerhalb des Datensatzes",\n"samples": [\n${samples.map((x) => JSON.stringify(x)).join(',\n')}\n],\n"orbits": [\n${orbits.map((x) => JSON.stringify(x)).join(',\n')}\n],\n"phases": [\n${phases.map((x) => JSON.stringify(x)).join(',\n')}\n]}\n`,
);
