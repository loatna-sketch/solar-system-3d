// Einmalig ausführen: node scripts/fetch-landmarks.mjs   (hinter einem HTTP-Proxy: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=<ca-bundle> voranstellen)
// Holt die Orientierungspunkte der Galaxiekarte (ADR 0008, M11.6) per TAP aus SIMBAD und schreibt src/data/landmarks.json.
// Sterne: Entfernung aus der Parallaxe (sim/parallax.ts). Plejaden und Orionnebel: Position aus SIMBAD, Entfernung fest aus der Literatur.
// Die CI nutzt nur die committete Datei.
// Achtung: Die committete Datei ist von Hand kuratiert (SIMBAD war bei M11.6 nicht erreichbar); ein Lauf überschreibt sie mit SIMBAD-Werten.
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const OUT = new URL('../src/data/landmarks.json', import.meta.url);
// SIMBAD_TAP überschreibt den Endpunkt, z. B. mit dem Mirror https://simbad.cfa.harvard.edu/simbad/sim-tap/sync
const TAP = process.env.SIMBAD_TAP ?? 'https://simbad.cds.unistra.fr/simbad/sim-tap/sync';
/** id, Anzeigename, SIMBAD-Bezeichner, feste Entfernung (sonst aus der Parallaxe) */
const LANDMARKS = [
  ['sirius', 'Sirius', '* alf CMa'],
  ['vega', 'Wega', '* alf Lyr'],
  ['arcturus', 'Arktur', '* alf Boo'],
  ['polaris', 'Polaris', '* alf UMi'],
  ['betelgeuse', 'Beteigeuze', '* alf Ori'],
  ['rigel', 'Rigel', '* bet Ori'],
  ['antares', 'Antares', '* alf Sco'],
  ['deneb', 'Deneb', '* alf Cyg'],
  ['pleiades', 'Plejaden (M45)', 'M 45', { distancePc: 135.9, source: 'Gaia Collaboration 2018, A&A 616, A10' }],
  ['orion-nebula', 'Orionnebel (M42)', 'M 42', { distancePc: 388, source: 'Kounkel et al. 2017, ApJ 834, 142' }],
];

// SIMBAD füllt Bezeichner mit Leerzeichen auf („M  45“): beide Schreibweisen abfragen
const ids = LANDMARKS.flatMap((l) => [...new Set([l[2], l[2].replace(/^M (\d\d) ?$/, 'M  $1')])])
  .map((s) => `'${s}'`)
  .join(',');
const adql = `select i.id, b.ra, b.dec, b.plx_value, b.plx_err, b.plx_bibcode from basic as b join ident as i on i.oidref = b.oid where i.id in (${ids})`;
const res = await fetch(`${TAP}?request=doQuery&lang=adql&format=json&query=${encodeURIComponent(adql)}`);
if (!res.ok) throw new Error(`TAP ${res.status}`);
const { metadata, data } = await res.json();
const columns = metadata.map((m) => m.name);
const normalize = (s) => s.replace(/\s+/g, ' ').trim();
const rows = new Map(data.map((r) => [normalize(r[columns.indexOf('id')]), Object.fromEntries(columns.map((c, i) => [c, r[i]]))]));

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
try {
  const { fromParallax } = await vite.ssrLoadModule('/src/sim/parallax.ts');
  const out = LANDMARKS.map(([id, name, ident, fixed]) => {
    const row = rows.get(ident);
    if (!row || row.ra == null || row.dec == null) throw new Error(`${name}: keine Position in SIMBAD (${ident})`);
    const position = { id, name, raDeg: row.ra, decDeg: row.dec };
    if (fixed) return { ...position, distancePc: fixed.distancePc, uncertain: false, source: `Position SIMBAD; Entfernung ${fixed.source}` };
    const d = fromParallax(row.plx_value, row.plx_err);
    if (!d) throw new Error(`${name}: keine brauchbare Parallaxe`);
    console.log(`${name}: plx ${row.plx_value} ± ${row.plx_err} mas → ${d.distancePc.toFixed(2)} pc${d.uncertain ? ' (≈)' : ''}`);
    return { ...position, ...d, source: `SIMBAD, Parallaxe ${row.plx_value} ± ${row.plx_err} mas (${row.plx_bibcode})` };
  });
  writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
  console.log(`geschrieben: ${out.length} Einträge`);
} finally {
  await vite.close();
}
