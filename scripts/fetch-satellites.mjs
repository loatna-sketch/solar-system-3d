// Einmalig ausführen: node scripts/fetch-satellites.mjs   (ADR 0011, M14.1)
// (hinter einem HTTP-Proxy: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=<ca-bundle> voranstellen)
// Lädt die Bahnen der L2-Teleskope aus JPL Horizons (VECTORS, geozentrisch 500@399, ekliptikal J2000, AU, AU/d, TDB),
// Raster 1 h in den ersten 10 Tagen, danach 12 h, gierig dezimiert (kubische Hermite-Interpolation, ε = 2e-3 · Erdabstand)
//  → public/data/satellites/index.json + <id>.json und die Fixture src/sim/__fixtures__/horizons-satellites.json.
// Die CI nutzt nur die committeten Dateien.
import { mkdirSync, writeFileSync } from 'node:fs';

const MIN_PER_DAY = 1440;
const MAX_ROWS = 20_000;
/** Die ersten Tage nach dem Start: schneller, gekrümmter Abflug → 1-h-Raster */
const EARLY_DAYS = 10;

const SATELLITES = [
  { id: 'jwst', name: 'James Webb (JWST)', kind: 'telescope', horizons: '-170' },
  { id: 'euclid', name: 'Euclid', kind: 'telescope', horizons: '-680' },
  // Gaia wurde am 27.03.2025 abgeschaltet und driftet seither von L2 weg
  { id: 'gaia', name: 'Gaia', kind: 'telescope', horizons: '-139479', end: '2025-03-27' },
];

// ---- Horizons ----
const jdOf = (min) => min / MIN_PER_DAY;
async function horizons(params) {
  const p = new URLSearchParams({
    format: 'json', EPHEM_TYPE: 'VECTORS', CENTER: "'500@399'", REF_PLANE: 'ECLIPTIC', REF_SYSTEM: 'ICRF',
    OUT_UNITS: 'AU-D', VEC_TABLE: '2', CSV_FORMAT: 'YES', TIME_TYPE: 'TDB', ...params,
  });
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
for (const sat of SATELLITES) {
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
  JSON.stringify({ source: 'JPL Horizons (ssd.jpl.nasa.gov), geocentric, ecliptic J2000, AU, AU/d, TDB', fetched: new Date().toISOString().slice(0, 10), satellites: index }, null, 1) + '\n',
);
writeFileSync(
  new URL('../src/sim/__fixtures__/horizons-satellites.json', import.meta.url),
  `{"source": "JPL Horizons, geocentric, ecliptic J2000, AU, TDB; Zeitpunkte außerhalb des Datensatzes",\n"samples": [\n${samples.map((x) => JSON.stringify(x)).join(',\n')}\n]}\n`,
);
