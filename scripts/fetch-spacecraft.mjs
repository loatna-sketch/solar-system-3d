// Einmalig ausführen: node scripts/fetch-spacecraft.mjs [id ...]   (ADR 0005, M8.1)
// Mit Sonden-IDs als Argument werden nur diese neu geladen und in index.json / Fixture eingemischt (M8.4).
// (hinter einem HTTP-Proxy: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=<ca-bundle> voranstellen; HORIZONS_CACHE=<dir> cacht die Antworten)
// Lädt Raumsondenbahnen aus JPL Horizons (VECTORS, VEC_TABLE=2: Position + Geschwindigkeit, ekliptikal J2000, AU, AU/d, TDB):
//  - Kreuzflug heliozentrisch (CENTER 500@10), Begegnungen (Abstand < Z_p) planetozentrisch (500@<Körper>),
//  - gierig dezimiert (kubische Hermite-Interpolation trifft jeden entfernten Punkt auf ε genau),
//  → public/data/spacecraft/index.json + <id>.json und die Fixture src/sim/__fixtures__/horizons-spacecraft.json.
// Die CI nutzt nur die committeten Dateien.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { arrivalJd } from './arrival.mjs';

const AU_KM = 149_597_870.7;
const END_JD = 2469807.5; // 2050-01-01
const MIN_PER_DAY = 1440;
/** Screening: Begegnungskandidat, wenn der Abstand auf dem 1-d-Raster < Z_p + Spielraum (≈ 60 km/s · 1 d) */
const SCREEN_MARGIN_KM = 5.2e6;
const MAX_ROWS = 20_000;
const CACHE = process.env.HORIZONS_CACHE;

const SPACECRAFT = [
  { id: 'voyager1', name: 'Voyager 1', horizons: '-31' },
  { id: 'voyager2', name: 'Voyager 2', horizons: '-32' },
  { id: 'pioneer10', name: 'Pioneer 10', horizons: '-23' },
  { id: 'pioneer11', name: 'Pioneer 11', horizons: '-24' },
  { id: 'newhorizons', name: 'New Horizons', horizons: '-98' },
  { id: 'cassini', name: 'Cassini', horizons: '-82' }, // Orbiter (M8.4)
  { id: 'juno', name: 'Juno', horizons: '-61' }, // Orbiter (M8.4)
];
/** Horizons-Körperzentren; Pluto = Körper 999 (nicht das Systembaryzentrum) */
const BODY_CENTER = {
  mercury: '199', venus: '299', earth: '399', mars: '499', jupiter: '599', saturn: '699', uranus: '799', neptune: '899',
  pluto: '999', ceres: '2000001', eris: '136199;', haumea: '136108;', makemake: '136472;', // Systembaryzentren, nur fürs Screening (eine Begegnung mit ihnen bricht ab)
};

// ---- Körperdaten: Z_p = max(30 R_p, größte Mond-Apoapsis) ----
const bodies = JSON.parse(readFileSync(new URL('../src/data/bodies.json', import.meta.url), 'utf8'));
const ENC_BODIES = bodies.filter((b) => BODY_CENTER[b.id]).map((b) => {
  const apoKm = Math.max(0, ...bodies.filter((m) => m.parent === b.id).map((m) => m.orbit.a[0] * (1 + m.orbit.e[0]) * AU_KM));
  return { id: b.id, radiusKm: b.radiusKm, zKm: Math.max(30 * b.radiusKm, apoKm), center: BODY_CENTER[b.id] };
});

// ---- Horizons ----
const jdOf = (min) => min / MIN_PER_DAY;
const jd6 = (min) => Number(jdOf(min).toFixed(6));
/** Abfrage über den Minuten-Raster (ganze Minuten seit JD 0); Zeilen: { m, r: Vec3 (AU), v: Vec3 (AU/d) } */
async function query(command, center, startMin, stopMin, step) {
  const p = new URLSearchParams({
    format: 'json', COMMAND: `'${command}'`, EPHEM_TYPE: 'VECTORS', CENTER: `'${center}'`, REF_PLANE: 'ECLIPTIC', REF_SYSTEM: 'ICRF',
    OUT_UNITS: 'AU-D', VEC_TABLE: '2', CSV_FORMAT: 'YES', TIME_TYPE: 'TDB',
    START_TIME: `'JD ${jdOf(startMin).toFixed(8)}'`, STOP_TIME: `'JD ${jdOf(stopMin).toFixed(8)}'`, STEP_SIZE: `'${step}'`,
  });
  const url = `https://ssd.jpl.nasa.gov/api/horizons.api?${p}`;
  const file = CACHE && join(CACHE, createHash('sha1').update(url).digest('hex') + '.json');
  let text;
  if (file && existsSync(file)) text = readFileSync(file, 'utf8');
  else {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        text = JSON.stringify(await res.json());
        break;
      } catch (e) {
        if (attempt >= 3) throw e;
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      }
    }
    if (file) {
      mkdirSync(CACHE, { recursive: true });
      writeFileSync(file, text);
    }
  }
  const { result } = JSON.parse(text);
  const block = result.split('$$SOE')[1]?.split('$$EOE')[0];
  if (!block) throw new Error(`${command}@${center}: keine Daten\n${result.slice(0, 600)}`);
  return block.trim().split('\n').map((line) => {
    const f = line.split(',').map((s) => s.trim());
    const [x, y, z, vx, vy, vz] = f.slice(2, 8).map(Number);
    return { m: Math.round(Number(f[0]) * MIN_PER_DAY), r: [x, y, z], v: [vx, vy, vz] };
  });
}

/** Raster startMin, startMin + stepMin, … ≤ stopMin (in Teilanfragen) plus der exakte Endpunkt stopMin */
async function fetchGrid(command, center, startMin, stopMin, stepMin, step) {
  const rows = [];
  for (let a = startMin; a <= stopMin; a += MAX_ROWS * stepMin) {
    const b = Math.min(stopMin, a + (MAX_ROWS - 1) * stepMin);
    rows.push(...(await query(command, center, a, b, step)));
  }
  if (rows[rows.length - 1].m !== stopMin) rows.push(await fetchOne(command, center, stopMin));
  return rows;
}
async function fetchOne(command, center, m) {
  // m − 2 … m statt m … m + 1: am Datenende (2050-01-01) ist ein späterer Zeitpunkt ungültig
  return (await query(command, center, m - 2, m, '1 m')).find((p) => p.m === m);
}

/** Abdeckung: Anfang und Ende der Horizons-Daten (aus den Fehlermeldungen) → ganze Stunden */
async function coverage(command) {
  const range = async (a, b) => {
    const p = new URLSearchParams({
      format: 'json', COMMAND: `'${command}'`, EPHEM_TYPE: 'VECTORS', CENTER: "'500@10'", OUT_UNITS: 'AU-D', TIME_TYPE: 'TDB',
      START_TIME: `'JD ${a}'`, STOP_TIME: `'JD ${b}'`, STEP_SIZE: "'1000 d'",
    });
    const res = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${p}`);
    return (await res.json()).result;
  };
  const stamp = (text, word) => {
    const m = text.match(new RegExp(`${word} A\\.D\\. (\\d{4})-(\\w{3})-(\\d\\d) (\\d\\d):(\\d\\d):(\\d\\d)`));
    if (!m) return null;
    const mon = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'].indexOf(m[2]);
    return Date.UTC(+m[1], mon, +m[3], +m[4], +m[5], +m[6]) / 86400000 + 2440587.5;
  };
  const first = stamp(await range(2400000.5, 2400010.5), 'prior to');
  if (first === null) throw new Error(`${command}: Datenbeginn nicht erkennbar`);
  const afterText = await range(2460000.5, 2500000.5);
  const last = Math.min(END_JD, stamp(afterText, 'after') ?? END_JD);
  return { startMin: Math.ceil((first + 0.01) * 24) * 60, endMin: Math.floor(last * 24) * 60 };
}

// ---- Hermite / Dezimierung ----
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

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
const sig = (x) => Number(x.toPrecision(9));
const section = (frame, rows) => ({
  frame,
  t: rows.map((p) => Number(p.t.toFixed(6))),
  r: rows.flatMap((p) => p.r.map(sig)),
  v: rows.flatMap((p) => p.v.map(sig)),
});
const toRows = (rows) => rows.map((p) => ({ t: jdOf(p.m), r: p.r, v: p.v }));

// ---- Hauptlauf ----
const wanted = process.argv.slice(2);
const list = SPACECRAFT.filter((s) => !wanted.length || wanted.includes(s.id));
const cov = new Map();
for (const s of list) cov.set(s.id, await coverage(s.horizons));
const gridStart = Math.min(...[...cov.values()].map((c) => c.startMin));
const gridEnd = Math.max(...[...cov.values()].map((c) => c.endMin));
const dayGrid = (m) => Math.ceil(m / MIN_PER_DAY) * MIN_PER_DAY;

// Körperpositionen auf dem gemeinsamen 1-d-Raster (nur für das Screening)
const bodyGrid = new Map();
for (const b of ENC_BODIES) {
  const rows = await fetchGrid(b.center, '500@10', dayGrid(gridStart), gridEnd, MIN_PER_DAY, '1 d');
  bodyGrid.set(b.id, new Map(rows.map((p) => [p.m, p.r])));
  console.log(`Körper ${b.id}: ${rows.length} Zeilen`);
}

const index = [];
const fixture = { source: 'JPL Horizons, ecliptic J2000, AU, AU/d, TDB; Zeitpunkte außerhalb des Datensatzes', samples: [] };
const sizes = [];
for (const sc of list) {
  const { startMin, endMin } = cov.get(sc.id);
  const day = await fetchGrid(sc.horizons, '500@10', dayGrid(startMin), endMin, MIN_PER_DAY, '1 d');
  console.log(`${sc.id}: Abdeckung JD ${jdOf(startMin).toFixed(3)}–${jdOf(endMin).toFixed(3)}, ${day.length} Tageszeilen`);

  // 1. Screening auf dem 1-d-Raster → Kandidatenfenster je Körper
  const encounters = [];
  for (const b of ENC_BODIES) {
    const grid = bodyGrid.get(b.id);
    const near = day.filter((p) => grid.has(p.m) && norm(sub(p.r, grid.get(p.m))) * AU_KM < b.zKm + SCREEN_MARGIN_KM).map((p) => p.m);
    // Cluster (Lücke ≤ 5 d), dann auf 1 h verfeinern
    const clusters = [];
    for (const m of near) {
      const last = clusters[clusters.length - 1];
      if (last && m - last[1] <= 5 * MIN_PER_DAY) last[1] = m;
      else clusters.push([m, m]);
    }
    for (const [c0, c1] of clusters) {
      const a = Math.max(startMin, c0 - 2 * MIN_PER_DAY);
      const z = Math.min(endMin, c1 + 2 * MIN_PER_DAY);
      const hourly = await fetchGrid(sc.horizons, `500@${b.center}`, a, z, 60, '1 h');
      const inside = hourly.filter((p) => norm(p.r) * AU_KM < b.zKm);
      if (!inside.length) continue;
      if (b.center.endsWith(';')) throw new Error(`${sc.id}: Begegnung mit ${b.id} – Zentrum nicht unterstützt`);
      const m0 = inside[0].m;
      const m1 = inside[inside.length - 1].m;
      const win = hourly.filter((p) => p.m >= m0 && p.m <= m1);
      if (win.length < 2) throw new Error(`${sc.id}/${b.id}: Begegnung mit < 2 Stundenpunkten – Fenster erweitern`);
      if (win.some((p) => !(norm(p.r) * AU_KM < b.zKm))) console.warn(`  Warnung: ${sc.id}/${b.id}: Abstand nicht zusammenhängend < Z`);
      // 10-min-Raster innerhalb von 20 R_p
      const close = win.filter((p) => norm(p.r) * AU_KM < 20 * b.radiusKm);
      let rows = win;
      if (close.length) {
        // ±1 h Polster: bei schnellen Vorbeiflügen (New Horizons/Pluto) liegt mitunter nur ein Stundenpunkt innerhalb von 20 R_p
        const f = await fetchGrid(sc.horizons, `500@${b.center}`, Math.max(m0, close[0].m - 60), Math.min(m1, close[close.length - 1].m + 60), 10, '10 m');
        rows = [...win.filter((p) => p.m < f[0].m), ...f, ...win.filter((p) => p.m > f[f.length - 1].m)];
      }
      encounters.push({ body: b, m0, m1, rows });
    }
  }
  encounters.sort((x, y) => x.m0 - y.m0);
  for (let k = 1; k < encounters.length; k++) if (encounters[k].m0 < encounters[k - 1].m1) throw new Error(`${sc.id}: Begegnungen überlappen`);

  // 2. Abschnitte: Kreuzflug heliozentrisch zwischen den Begegnungen, Begegnungen planetozentrisch (Grenze gehört zum späteren Abschnitt)
  const sections = [];
  const meta = [];
  const cruise = async (a, b) => {
    if (b <= a) return;
    const rows = [await fetchOne(sc.horizons, '500@10', a), ...day.filter((p) => p.m > a && p.m < b), await fetchOne(sc.horizons, '500@10', b)];
    const dec = decimate(toRows(rows), () => 1e-4);
    console.log(`  Kreuzflug ${jdOf(a).toFixed(1)}–${jdOf(b).toFixed(1)}: ${rows.length} → ${dec.length}`);
    sections.push(section('sun', dec));
  };
  let at = startMin;
  for (const e of encounters) {
    await cruise(at, e.m0);
    const rows = toRows(e.rows);
    const dec = decimate(rows, (p) => 2e-3 * norm(p.r));
    // Größte Annäherung: Minimum der Hermite-Interpolation (1-s-Raster) über die Nachbarintervalle des nächsten Rasterpunkts
    let bi = 0;
    rows.forEach((p, k) => {
      if (norm(p.r) < norm(rows[bi].r)) bi = k;
    });
    const best = { t: rows[bi].t, d: norm(rows[bi].r) };
    for (let k = Math.max(0, bi - 1); k < Math.min(rows.length - 1, bi + 1); k++) {
      const a = rows[k];
      const b = rows[k + 1];
      for (let t = a.t; t <= b.t; t += 1 / 86400) {
        const d = norm(hermite(a.t, a.r, a.v, b.t, b.r, b.v, t));
        if (d < best.d) {
          best.d = d;
          best.t = t;
        }
      }
    }
    console.log(`  Begegnung ${e.body.id} ${jdOf(e.m0).toFixed(2)}–${jdOf(e.m1).toFixed(2)}: ${rows.length} → ${dec.length}, größte Annäherung ${(best.d * AU_KM).toFixed(0)} km`);
    sections.push(section(e.body.id, dec));
    meta.push({ body: e.body.id, start: jd6(e.m0), end: jd6(e.m1), closestJd: Number(best.t.toFixed(6)), arrivalJd: arrivalJd(rows, Number(best.t.toFixed(6))), closestKm: Math.round(best.d * AU_KM) });
    at = e.m1;
  }
  await cruise(at, endMin);

  const file = { id: sc.id, sections };
  const text = JSON.stringify(file);
  writeFileSync(new URL(`../public/data/spacecraft/${sc.id}.json`, import.meta.url), text);
  sizes.push([sc.id, text.length]);
  index.push({ id: sc.id, name: sc.name, horizons: sc.horizons, startJd: jd6(startMin), endJd: jd6(endMin), encounters: meta });

  // 3. Fixture: 12 Zeitpunkte außerhalb des Datensatzes (je Begegnung ±2 h um die größte Annäherung, Rest gleichmäßig, lange Begegnungen + 4)
  const off = 17 / MIN_PER_DAY; // krumme Minute → nie auf dem Raster
  const times = [];
  for (const e of meta) {
    const dt = Math.min(2 / 24, (e.end - e.start) / 4); // kurze Begegnungen (Pluto, 2 h): Proben innerhalb des Abschnitts
    times.push(e.closestJd - dt + off, e.closestJd + dt + off);
  }
  const lo = jdOf(startMin) + 1 / 24;
  const hi = jdOf(endMin) - 1 / 24;
  for (let k = times.length - 1; k >= 0; k--) if (times[k] < lo || times[k] > hi) times.splice(k, 1);
  // Orbiter: lange Begegnungsabschnitte (> 1 a) bekommen 4 weitere gleichverteilte Proben (nicht auf dem 10-min-Raster)
  for (const e of meta) if (e.end - e.start > 365) for (let k = 1; k <= 4; k++) times.push(e.start + (k / 5) * (e.end - e.start) + off * 3);
  const rest = 12 - times.length;
  for (let k = 0; k < rest; k++) times.push(jdOf(startMin) + ((k + 0.5) / rest) * (jdOf(endMin) - jdOf(startMin)) + off * 7);
  times.sort((a, b) => a - b);
  const fetchAt = async (command, center) => {
    const p = new URLSearchParams({
      format: 'json', COMMAND: `'${command}'`, EPHEM_TYPE: 'VECTORS', CENTER: `'${center}'`, REF_PLANE: 'ECLIPTIC', REF_SYSTEM: 'ICRF',
      OUT_UNITS: 'AU-D', VEC_TABLE: '2', CSV_FORMAT: 'YES', TIME_TYPE: 'TDB', TLIST_TYPE: 'JD',
      TLIST: times.map((t) => `'${t.toFixed(6)}'`).join(' '),
    });
    const res = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${p}`);
    const block = (await res.json()).result?.split('$$SOE')[1]?.split('$$EOE')[0];
    if (!block) throw new Error(`Fixture ${sc.id}@${center}: keine Daten`);
    return block.trim().split('\n').map((l) => l.split(',').map((s) => s.trim()).slice(0, 8).map(Number));
  };
  const helio = await fetchAt(sc.horizons, '500@10');
  const local = new Map();
  for (const e of meta) if (!local.has(e.body)) local.set(e.body, await fetchAt(sc.horizons, `500@${BODY_CENTER[e.body]}`));
  times.forEach((t, k) => {
    const [jd, , x, y, z, vx, vy, vz] = helio[k];
    const sample = { id: sc.id, jd, frame: 'sun', r: [x, y, z], v: [vx, vy, vz] };
    const enc = meta.find((e) => t >= e.start && t <= e.end);
    if (enc) {
      const [, , lx, ly, lz, lvx, lvy, lvz] = local.get(enc.body)[k];
      sample.frame = enc.body;
      sample.helio = sample.r;
      sample.r = [lx, ly, lz];
      sample.v = [lvx, lvy, lvz];
    }
    fixture.samples.push(sample);
  });
}

const dir = new URL('../public/data/spacecraft/', import.meta.url);
const fixtureUrl = new URL('../src/sim/__fixtures__/horizons-spacecraft.json', import.meta.url);
// Teilläufe mischen sich in die vorhandenen Dateien ein (Reihenfolge wie in SPACECRAFT)
const old = wanted.length ? JSON.parse(readFileSync(new URL('index.json', dir), 'utf8')) : { spacecraft: [] };
const oldSamples = wanted.length ? JSON.parse(readFileSync(fixtureUrl, 'utf8')).samples : [];
const order = (id) => SPACECRAFT.findIndex((s) => s.id === id);
const allIndex = [...old.spacecraft.filter((s) => !list.some((l) => l.id === s.id)), ...index].sort((a, b) => order(a.id) - order(b.id));
const allSamples = [...oldSamples.filter((x) => !list.some((l) => l.id === x.id)), ...fixture.samples].sort((a, b) => order(a.id) - order(b.id));
writeFileSync(
  new URL('index.json', dir),
  JSON.stringify({ source: 'JPL Horizons (ssd.jpl.nasa.gov), ecliptic J2000, AU, AU/d, TDB', fetched: new Date().toISOString().slice(0, 10), spacecraft: allIndex }, null, 1) + '\n',
);
writeFileSync(fixtureUrl, `{"source": ${JSON.stringify(fixture.source)},\n"samples": [\n${allSamples.map((x) => JSON.stringify(x)).join(',\n')}\n]}\n`);
console.log('Größen (Bytes):', Object.fromEntries(sizes), 'Summe', sizes.reduce((s, [, n]) => s + n, 0));
