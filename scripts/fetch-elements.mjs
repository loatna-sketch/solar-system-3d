// Einmalig ausführen: node scripts/fetch-elements.mjs [dwarfs|moons]   (hinter einem HTTP-Proxy: NODE_USE_ENV_PROXY=1 voranstellen)
// Holt oskulierende Elemente (ekliptikal J2000) aus JPL Horizons (1900-01-01 … 2050-01-01, Schritt 10 d),
// fittet Mittelelemente mit linearen Raten (ADR 0003) und schreibt sie in src/data/bodies.json:
// - dwarfs: heliozentrische `orbit`-Blöcke der Körper in DWARFS (die Einträge selbst stehen schon dort).
// - moons: die 31 Monde aus MOONS, planetozentrisch (Zentrum 500@<Elternkörper>); die Einträge werden am Dateiende komplett neu erzeugt.
// Die CI nutzt nur die committeten Daten und Fixtures.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BODIES_URL = new URL('../src/data/bodies.json', import.meta.url);
/** bodies.json-ID → Horizons-Kommando (Pluto = Systembaryzentrum 9) */
export const DWARFS = { ceres: '1;', pluto: '9', eris: '136199;', haumea: '136108;', makemake: '136472;' };
/** Zentrum-Code der Elternkörper (Horizons) */
export const PARENT_CENTER = { earth: '399', mars: '499', jupiter: '599', saturn: '699', uranus: '799', neptune: '899', pluto: '999', eris: '20136199' };
const GRAY = '#9a9a9a';
const MU_MOON = 0.0123000371;
const MU_CHARON = 0.1218;
/**
 * Monde (ADR 0003): [id, Name, Horizons-ID, Eltern-id, mittlerer Radius km, Farbe, Optionen].

 * center = abweichendes Horizons-Zentrum: Nix/Hydra kreisen um das Pluto-Systembaryzentrum (9), relativ zu Pluto selbst wären e ≈ 0,3 Artefakt;
 * sie werden trotzdem um den Pluto-Körper gezeichnet (Versatz ≤ 2000 km bei 48 000 km Abstand, ≤ 2,4°, in Kauf genommen).
 * libration = Resonanz-Term in L zusätzlich fitten (fitLibration).
 * range = abweichender Fit-Zeitraum, wo Horizons nicht 1900–2050 abdeckt; massRatio = Mond/Elternkörper-Masse (Baryzentrum-Korrektur).
 * Eris-Zentrum 20136199 = Baryzentrum der Satellitenlösung (Eris-Offset < 1 % des Abstands, ignoriert).
 */
export const MOONS = [
  ['moon', 'Mond', '301', 'earth', 1737.4, GRAY, { massRatio: MU_MOON }],
  ['phobos', 'Phobos', '401', 'mars', 11.08, '#6b5f55'],
  ['deimos', 'Deimos', '402', 'mars', 6.2, '#6b5f55'],
  ['amalthea', 'Amalthea', '505', 'jupiter', 83.5, GRAY],
  ['io', 'Io', '501', 'jupiter', 1821.6, '#d9c26a'],
  ['europa', 'Europa', '502', 'jupiter', 1560.8, '#c9b9a0'],
  ['ganymede', 'Ganymed', '503', 'jupiter', 2631.2, GRAY],
  ['callisto', 'Kallisto', '504', 'jupiter', 2410.3, GRAY],
  ['himalia', 'Himalia', '506', 'jupiter', 85, GRAY],
  ['mimas', 'Mimas', '601', 'saturn', 198.2, GRAY, { libration: true }],
  ['enceladus', 'Enceladus', '602', 'saturn', 252.1, '#f2f2f2'],
  ['tethys', 'Tethys', '603', 'saturn', 531.1, GRAY],
  ['dione', 'Dione', '604', 'saturn', 561.4, GRAY],
  ['rhea', 'Rhea', '605', 'saturn', 763.8, GRAY],
  ['titan', 'Titan', '606', 'saturn', 2574.7, '#d4a04c'],
  ['hyperion', 'Hyperion', '607', 'saturn', 135, GRAY],
  ['iapetus', 'Iapetus', '608', 'saturn', 734.5, GRAY],
  ['phoebe', 'Phoebe', '609', 'saturn', 106.5, GRAY],
  ['puck', 'Puck', '715', 'uranus', 81, GRAY, { range: ['1900-01-02', '2050-01-01'] }],
  ['miranda', 'Miranda', '705', 'uranus', 235.8, GRAY],
  ['ariel', 'Ariel', '701', 'uranus', 578.9, GRAY],
  ['umbriel', 'Umbriel', '702', 'uranus', 584.7, GRAY],
  ['titania', 'Titania', '703', 'uranus', 788.9, GRAY],
  ['oberon', 'Oberon', '704', 'uranus', 761.4, GRAY],
  ['proteus', 'Proteus', '808', 'neptune', 210, GRAY],
  ['triton', 'Triton', '801', 'neptune', 1353.4, '#c8b8b0'],
  ['nereid', 'Nereid', '802', 'neptune', 170, GRAY],
  ['charon', 'Charon', '901', 'pluto', 606, GRAY, { massRatio: MU_CHARON }],
  ['nix', 'Nix', '902', 'pluto', 19, GRAY, { center: '9' }],
  ['hydra', 'Hydra', '903', 'pluto', 19, GRAY, { center: '9' }],
  ['dysnomia', 'Dysnomia', '120136199', 'eris', 350, GRAY, { range: ['2000-01-01', '2030-01-01'] }],
];
const JD_J2000 = 2451545.0;
const DAYS_PER_CENTURY = 36525;

/** Winkel nach (−180, 180] */
const wrap = (deg) => deg - 360 * Math.round(deg / 360);

/** Entrollt eine Winkelfolge (Grad): benachbarte Werte unterscheiden sich um höchstens 180° */
function unwrap(values) {
  const out = [values[0]];
  for (let i = 1; i < values.length; i++) out.push(out[i - 1] + wrap(values[i] - out[i - 1]));
  return out;
}

/** Lineare Regression y = c + s·t */
function regress(t, y) {
  const n = t.length;
  const tm = t.reduce((s, v) => s + v, 0) / n;
  const ym = y.reduce((s, v) => s + v, 0) / n;
  let stt = 0, sty = 0;
  for (let i = 0; i < n; i++) {
    stt += (t[i] - tm) ** 2;
    sty += (t[i] - tm) * (y[i] - ym);
  }
  const slope = sty / stt;
  return [ym - slope * tm, slope];
}

const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
const round = (x) => Number(x.toPrecision(10));

/**
 * rows: { jd, e, I, node, w, M, n, a } (Winkel in Grad, n in Grad/Tag).
 * Liefert OrbitalElements ([Wert bei J2000, Rate pro Jahrhundert]).
 */
/**
 * Sinus-Fit y ≈ amp·sin(2π·T·100/P + phase) (T in Jahrhunderten, P in Jahren): scannt P in [minYears, maxYears]
 * (Schritt 0,5 %) und nimmt das P mit der kleinsten Restquadratsumme. Für Resonanz-Librationen (Mimas–Tethys; bei Hyperion brachte er nichts: Amplitude 0,15°).
 */
export function fitLibration(T, y, minYears = 5, maxYears = 150) {
  let best = null;
  for (let P = minYears; P <= maxYears; P *= 1.005) {
    const w = (2 * Math.PI * 100) / P;
    let ss = 0, cc = 0, sc = 0, sy = 0, cy = 0;
    for (let i = 0; i < T.length; i++) {
      const sn = Math.sin(w * T[i]), cs = Math.cos(w * T[i]);
      ss += sn * sn; cc += cs * cs; sc += sn * cs; sy += sn * y[i]; cy += cs * y[i];
    }
    const det = ss * cc - sc * sc;
    const A = (sy * cc - cy * sc) / det; // Koeffizient von sin
    const B = (cy * ss - sy * sc) / det; // Koeffizient von cos
    let res = 0;
    for (let i = 0; i < T.length; i++) res += (y[i] - A * Math.sin(w * T[i]) - B * Math.cos(w * T[i])) ** 2;
    if (!best || res < best.res) best = { res, P, A, B };
  }
  return { amp: round(Math.hypot(best.A, best.B)), periodYears: round(best.P), phase: round((Math.atan2(best.B, best.A) * 180) / Math.PI) };
}

export function fitMeanElements(rows, withLibration = false) {
  const T = rows.map((r) => (r.jd - JD_J2000) / DAYS_PER_CENTURY);
  const node = unwrap(rows.map((r) => r.node));
  const peri = unwrap(rows.map((r) => r.node + r.w));
  // L: Rate vorab aus dem mittleren N schätzen, Residuum entrollen (Schritt 10 d bleibt weit unter 180°)
  const nMean = mean(rows.map((r) => r.n));
  const lRaw = rows.map((r) => r.node + r.w + r.M - nMean * (r.jd - JD_J2000));
  const [l0, lSlope] = regress(T, unwrap(lRaw));
  const pair = (v) => [round(v[0]), round(v[1])];
  // Winkel-Achsenabschnitt nach [0, 360): ändert die Rate nicht
  const angle = (v) => pair([v[0] - 360 * Math.floor(v[0] / 360), v[1]]);
  const libration = withLibration ? fitLibration(T, unwrap(lRaw).map((v, i) => v - (l0 + lSlope * T[i]))) : undefined;
  return {
    ...(libration && { libration }),
    a: [round(mean(rows.map((r) => r.a))), 0],
    e: [round(mean(rows.map((r) => r.e))), 0],
    I: pair(regress(T, rows.map((r) => r.I))),
    L: angle([l0, lSlope + nMean * DAYS_PER_CENTURY]),
    longPeri: angle(regress(T, peri)),
    longNode: angle(regress(T, node)),
  };
}

async function fetchRows(command, center = '500@10', [start, stop] = ['1900-01-01', '2050-01-01']) {
  const params = new URLSearchParams({
    format: 'json', COMMAND: `'${command}'`, EPHEM_TYPE: 'ELEMENTS', CENTER: `'${center}'`,
    REF_PLANE: 'ECLIPTIC', REF_SYSTEM: 'ICRF', OUT_UNITS: 'AU-D', CSV_FORMAT: 'YES',
    START_TIME: `'${start}'`, STOP_TIME: `'${stop}'`, STEP_SIZE: "'10 d'",
  });
  const res = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${params}`);
  if (!res.ok) throw new Error(`${command}: HTTP ${res.status}`);
  const { result } = await res.json();
  const block = result.split('$$SOE')[1]?.split('$$EOE')[0];
  if (!block) throw new Error(`${command}: keine Daten\n${result}`);
  // Spalten: JDTDB, Datum, EC, QR, IN, OM, W, Tp, N, MA, TA, A, AD, PR
  return block.trim().split('\n').map((line) => {
    const c = line.split(',').map((s) => s.trim());
    return { jd: +c[0], e: +c[2], I: +c[4], node: +c[5], w: +c[6], n: +c[8], M: +c[9], a: +c[11] };
  });
}

const fmt = (pair) => `[${pair.join(', ')}]`;
const fmtOrbit = (o) =>
  `    "orbit": {\n      "a": ${fmt(o.a)}, "e": ${fmt(o.e)}, "I": ${fmt(o.I)},\n` +
  `      "L": ${fmt(o.L)}, "longPeri": ${fmt(o.longPeri)}, "longNode": ${fmt(o.longNode)}` +
  (o.libration ? `,\n      "libration": {"amp": ${o.libration.amp}, "periodYears": ${o.libration.periodYears}, "phase": ${o.libration.phase}}` : '') +
  `\n    }`;
/** Ersetzt nur den orbit-Block des Körpers `id` (Text-Patch: Planeten und Formatierung bleiben unangetastet) */
export function patchOrbit(text, id, orbit) {
  const re = new RegExp(`("id": "${id}"[^\\n]*\\n)    "orbit": \\{[\\s\\S]*?\\n    \\}`);
  if (!re.test(text)) throw new Error(`${id}: kein orbit-Block in bodies.json`);
  return text.replace(re, (_, head) => head + fmtOrbit(orbit));
}

/**
 * Vollständiger bodies.json-Eintrag eines Mondes. Pol = Pol des Elternkörpers, Rotationsrate = mittlere Bewegung, w0 = 0
 * (ohne Textur unsichtbar, ADR 0003; synchrone Rotation folgt in M6.6).
 */
export function moonEntry(moon, orbit, parentPole) {
  const [id, name, , parent, radiusKm, color, opts = {}] = moon;
  const mass = opts.massRatio ? `, "massRatio": ${opts.massRatio}` : '';
  const rate = round(orbit.L[1] / DAYS_PER_CENTURY);
  return (
    `  {\n    "id": "${id}", "name": "${name}", "type": "moon", "parent": "${parent}"${mass}, "radiusKm": ${radiusKm}, "color": "${color}", ` +
    `"pole": {"ra": ${parentPole.ra}, "dec": ${parentPole.dec}}, "rotation": {"w0": 0, "rate": ${rate}},\n${fmtOrbit(orbit)}\n  }`
  );
}

/** Ersetzt alle Mond-Einträge (stehen am Dateiende) durch `entries`; ohne vorhandene Monde wird angehängt */
export function patchMoons(text, entries) {
  const first = text.search(/,\n {2}\{\n {4}"id": "[^"]*"[^\n]*"type": "moon"/);
  const base = first >= 0 ? text.slice(0, first) : text.slice(0, text.lastIndexOf('\n]'));
  return base + entries.map((e) => `,\n${e}`).join('') + '\n]\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2] ?? 'all';
  let text = readFileSync(BODIES_URL, 'utf8');
  if (mode === 'all' || mode === 'dwarfs') {
    for (const [id, command] of Object.entries(DWARFS)) {
      const rows = await fetchRows(command);
      const orbit = fitMeanElements(rows);
      console.log(`${id}: ${rows.length} Zeilen`, JSON.stringify(orbit));
      text = patchOrbit(text, id, orbit);
    }
  }
  if (mode === 'all' || mode === 'moons') {
    const poles = Object.fromEntries(JSON.parse(text).map((b) => [b.id, b.pole]));
    const entries = [];
    for (const moon of MOONS) {
      const [id, , command, parent, , , opts = {}] = moon;
      const rows = await fetchRows(command, `500@${opts.center ?? PARENT_CENTER[parent]}`, opts.range);
      const orbit = fitMeanElements(rows, opts.libration);
      console.log(`${id}: ${rows.length} Zeilen`, JSON.stringify(orbit));
      entries.push(moonEntry(moon, orbit, poles[parent]));
    }
    text = patchMoons(text, entries);
  }
  writeFileSync(BODIES_URL, text);
}
