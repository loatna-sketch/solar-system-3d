// Einmalig ausführen: node scripts/fetch-elements.mjs   (hinter einem HTTP-Proxy: NODE_USE_ENV_PROXY=1 voranstellen)
// Holt oskulierende heliozentrische Elemente (ekliptikal J2000) der Zwergplaneten aus JPL Horizons
// (1900-01-01 … 2050-01-01, Schritt 10 d), fittet Mittelelemente mit linearen Raten (ADR 0003)
// und schreibt sie in src/data/bodies.json (nur die `orbit`-Blöcke der Körper in DWARFS; die Einträge selbst stehen schon dort).
// Die CI nutzt nur die committeten Daten und Fixtures.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BODIES_URL = new URL('../src/data/bodies.json', import.meta.url);
/** bodies.json-ID → Horizons-Kommando (Pluto = Systembaryzentrum 9) */
export const DWARFS = { ceres: '1;', pluto: '9', eris: '136199;', haumea: '136108;', makemake: '136472;' };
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
export function fitMeanElements(rows) {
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
  return {
    a: [round(mean(rows.map((r) => r.a))), 0],
    e: [round(mean(rows.map((r) => r.e))), 0],
    I: pair(regress(T, rows.map((r) => r.I))),
    L: angle([l0, lSlope + nMean * DAYS_PER_CENTURY]),
    longPeri: angle(regress(T, peri)),
    longNode: angle(regress(T, node)),
  };
}

async function fetchRows(command) {
  const params = new URLSearchParams({
    format: 'json', COMMAND: `'${command}'`, EPHEM_TYPE: 'ELEMENTS', CENTER: "'500@10'",
    REF_PLANE: 'ECLIPTIC', REF_SYSTEM: 'ICRF', OUT_UNITS: 'AU-D', CSV_FORMAT: 'YES',
    START_TIME: "'1900-01-01'", STOP_TIME: "'2050-01-01'", STEP_SIZE: "'10 d'",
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
  `      "L": ${fmt(o.L)}, "longPeri": ${fmt(o.longPeri)}, "longNode": ${fmt(o.longNode)}\n    }`;
/** Ersetzt nur den orbit-Block des Körpers `id` (Text-Patch: Planeten und Formatierung bleiben unangetastet) */
export function patchOrbit(text, id, orbit) {
  const re = new RegExp(`("id": "${id}"[^\\n]*\\n)    "orbit": \\{[\\s\\S]*?\\n    \\}`);
  if (!re.test(text)) throw new Error(`${id}: kein orbit-Block in bodies.json`);
  return text.replace(re, (_, head) => head + fmtOrbit(orbit));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let text = readFileSync(BODIES_URL, 'utf8');
  for (const [id, command] of Object.entries(DWARFS)) {
    const rows = await fetchRows(command);
    const orbit = fitMeanElements(rows);
    console.log(`${id}: ${rows.length} Zeilen`, JSON.stringify(orbit));
    text = patchOrbit(text, id, orbit);
  }
  writeFileSync(BODIES_URL, text);
}
