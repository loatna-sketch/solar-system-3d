// Einmalig ausführen: node scripts/fetch-comets.mjs   (ADR 0007, M10.3)
// (hinter einem HTTP-Proxy: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=<ca-bundle> voranstellen; HORIZONS_CACHE=<dir> cacht die Antworten)
// Holt aus JPL Horizons (EPHEM_TYPE=ELEMENTS, CENTER 500@10, Ekliptik J2000, AU, TDB) die oskulierenden Elemente je Komet zum Perihel Tp der
// Referenz-Erscheinung (`CAP<JD`: Erscheinungs-Record vor dem Referenzdatum) und schreibt src/data/comets.json. Dazu die Vektor-Fixture
// src/sim/__fixtures__/horizons-comets.json (VECTORS bei Tp, Tp ± 30 d, ± 1 a, ± 5 a). Hyperbolische Kometen (e ≥ 1) und nicht abrufbare
// Records werden mit Warnung verworfen, es werden keine Elemente erfunden. Die CI nutzt nur die committeten Dateien.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CACHE = process.env.HORIZONS_CACHE;
const OUT = new URL('../src/data/comets.json', import.meta.url);
const OUT_FIXTURE = new URL('../src/sim/__fixtures__/horizons-comets.json', import.meta.url);
const SOURCE = 'JPL Horizons (ssd.jpl.nasa.gov), oskulierende Elemente zum Perihel, heliozentrisch, Ekliptik J2000';

/** id, Name, Horizons-Bezeichnung, Referenz-Perihel (JD 12:00 TT des Perihel-Tages), Kernradius km, Schweiflänge bei 1 AU */
export const COMETS = [
  { id: 'halley', name: '1P/Halley', des: '1P', refJd: 2446470, radiusKm: 5.5, tailAu1: 0.1 },
  { id: 'encke', name: '2P/Encke', des: '2P', refJd: 2460239, radiusKm: 2.4, tailAu1: 0.02 },
  { id: '67p', name: '67P/Tschurjumow-Gerassimenko', des: '67P', refJd: 2457247, radiusKm: 2.0, tailAu1: 0.005 },
  { id: 'swift-tuttle', name: '109P/Swift-Tuttle', des: '109P', refJd: 2448970, radiusKm: 13, tailAu1: 0.1 },
  { id: 'hale-bopp', name: 'C/1995 O1 (Hale-Bopp)', des: 'C/1995 O1', refJd: 2450539, radiusKm: 30, tailAu1: 0.5 },
  { id: 'neowise', name: 'C/2020 F3 (NEOWISE)', des: 'C/2020 F3', refJd: 2459033, radiusKm: 2.5, tailAu1: 0.15 },
];

const num = (s) => Number(s.trim());

/** Rohe Horizons-Antwort (JSON) → Text, mit Wiederholung und optionalem Cache */
async function horizons(params) {
  const url = `https://ssd.jpl.nasa.gov/api/horizons.api?${new URLSearchParams({ format: 'json', ...params })}`;
  const file = CACHE && join(CACHE, createHash('sha1').update(url).digest('hex') + '.json');
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')).result;
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (file) {
        mkdirSync(CACHE, { recursive: true });
        writeFileSync(file, JSON.stringify(json));
      }
      return json.result;
    } catch (e) {
      if (attempt >= 3) throw e;
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
}

/** Datenzeilen zwischen $$SOE und $$EOE, jeweils als Felder (CSV) */
export function csvRows(text) {
  const a = text.indexOf('$$SOE');
  const b = text.indexOf('$$EOE');
  if (a < 0 || b < 0) throw new Error(`keine Daten: ${text.slice(0, 300)}`);
  return text.slice(a + 5, b).trim().split('\n').map((l) => l.split(',').map((f) => f.trim()));
}

/** ELEMENTS-Zeile: JDTDB, Datum, EC, QR, IN, OM, W, Tp, N, MA, TA, A, AD, PR */
export function parseElementsRow(f) {
  return { jd: num(f[0]), e: num(f[2]), q: num(f[3]), i: num(f[4]), node: num(f[5]), peri: num(f[6]), tpJd: num(f[7]) };
}

async function elements(des, capJd, start, stop) {
  const text = await horizons({
    COMMAND: `'DES=${des};CAP<${capJd}'`, EPHEM_TYPE: 'ELEMENTS', CENTER: "'500@10'", REF_PLANE: 'ECLIPTIC', REF_SYSTEM: 'ICRF', OUT_UNITS: 'AU-D',
    CSV_FORMAT: 'YES', TIME_TYPE: 'TDB', START_TIME: `'JD ${start}'`, STOP_TIME: `'JD ${stop}'`, STEP_SIZE: "'1 d'",
  });
  return csvRows(text).map(parseElementsRow);
}

async function vectors(des, capJd, jds) {
  const out = [];
  for (const jd of jds) {
    const text = await horizons({
      COMMAND: `'DES=${des};CAP<${capJd}'`, EPHEM_TYPE: 'VECTORS', CENTER: "'500@10'", REF_PLANE: 'ECLIPTIC', REF_SYSTEM: 'ICRF', OUT_UNITS: 'AU-D',
      VEC_TABLE: '1', CSV_FORMAT: 'YES', TIME_TYPE: 'TDB', START_TIME: `'JD ${jd.toFixed(6)}'`, STOP_TIME: `'JD ${(jd + 0.01).toFixed(6)}'`, STEP_SIZE: "'1 d'",
    });
    const f = csvRows(text)[0]; // JDTDB, Datum, X, Y, Z
    out.push({ jd: num(f[0]), x: num(f[2]), y: num(f[3]), z: num(f[4]) });
  }
  return out;
}

async function main() {
  const comets = [];
  const samples = [];
  for (const c of COMETS) {
    try {
      // 1) Tp aus dem Record der Referenz-Erscheinung, 2) Elemente exakt bei Tp
      const [row] = await elements(c.des, c.refJd + 30, c.refJd, c.refJd + 1);
      const [el] = await elements(c.des, c.refJd + 30, row.tpJd.toFixed(6), (row.tpJd + 0.01).toFixed(6));
      if (!(el.e < 1) || !(el.q > 0) || !Number.isFinite(el.tpJd)) throw new Error(`nicht elliptisch (e = ${el.e})`);
      if (Math.abs(el.tpJd - c.refJd) > 3) throw new Error(`Tp ${el.tpJd} weicht vom Referenzperihel ${c.refJd} ab`);
      comets.push({
        id: c.id, name: c.name, designation: c.des, q: el.q, e: el.e, i: el.i, node: el.node, peri: el.peri,
        tpJd: el.tpJd, epochJd: el.jd, radiusKm: c.radiusKm, tailAu1: c.tailAu1, source: SOURCE,
      });
      const tp = el.tpJd;
      const jds = [0, -30, 30, -365.25, 365.25, -5 * 365.25, 5 * 365.25].map((d) => tp + d);
      for (const s of await vectors(c.des, c.refJd + 30, jds)) samples.push({ id: c.id, ...s });
      console.log(`${c.id}: e=${el.e.toFixed(5)} q=${el.q.toFixed(4)} Tp=${el.tpJd.toFixed(4)}`);
    } catch (err) {
      console.warn(`WARNUNG ${c.id} verworfen: ${err.message}`);
    }
  }
  writeFileSync(OUT, JSON.stringify(comets, null, 2) + '\n');
  writeFileSync(OUT_FIXTURE, JSON.stringify({ source: 'JPL Horizons VECTORS, heliocentric ecliptic J2000, AU, TDB (Tp, Tp ± 30 d, ± 1 a, ± 5 a)', samples }, null, 2) + '\n');
  console.log(`comets.json: ${comets.length} Kometen, Fixture: ${samples.length} Stützstellen`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
