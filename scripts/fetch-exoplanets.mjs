// Einmalig ausführen: node scripts/fetch-exoplanets.mjs   (hinter einem HTTP-Proxy: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=<ca-bundle> voranstellen)
// Holt aus dem NASA Exoplanet Archive (TAP, Tabelle `ps`, default_flag=1) die Systeme Proxima Cen, Kepler-90, 55 Cnc, HR 8799,
// setzt sie mit `rowsToSystem` (src/sim/exoplanet.ts, Defaults siehe ADR 0006) um und schreibt sie neben das kuratierte TRAPPIST-1
// in src/data/exoplanets.json. Mit --compare werden die TRAPPIST-1-Archivzeilen gegen die kuratierten Werte ausgegeben.
// Die CI nutzt nur die committete Datei.
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const OUT = new URL('../src/data/exoplanets.json', import.meta.url);
const TAP = 'https://exoplanetarchive.ipac.caltech.edu/TAP/sync';
/** id, Anzeigename, Hostname im Archiv (Kepler-90 führt das Archiv unter „KOI-351“) */
const SYSTEMS = [
  ['proxima-cen', 'Proxima Cen', 'Proxima Cen'],
  ['kepler-90', 'Kepler-90', 'KOI-351'],
  ['55-cnc', '55 Cnc', '55 Cnc'],
  ['hr-8799', 'HR 8799', 'HR 8799'],
];
const COLUMNS =
  'hostname,pl_name,pl_letter,pl_orbper,pl_orbsmax,pl_orbeccen,pl_orblper,pl_orbincl,pl_tranmid,pl_orbtper,pl_rade,pl_bmasse,st_teff,st_rad,st_mass,st_lum,sy_dist,ra,dec,pl_refname';

async function query(hosts) {
  const list = hosts.map((h) => `'${h}'`).join(',');
  const adql = `select ${COLUMNS} from ps where default_flag=1 and hostname in (${list}) order by hostname,pl_orbper`;
  const res = await fetch(`${TAP}?query=${encodeURIComponent(adql)}&format=json`);
  if (!res.ok) throw new Error(`TAP ${res.status}`);
  return res.json();
}

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
try {
  const { rowsToSystem } = await vite.ssrLoadModule('/src/sim/exoplanet.ts');
  const rows = await query([...SYSTEMS.map((s) => s[2]), 'TRAPPIST-1']);
  const existing = JSON.parse(readFileSync(OUT, 'utf8'));
  const curated = existing.filter((s) => s.id === 'trappist-1');
  const fetched = [];
  for (const [id, name, host] of SYSTEMS) {
    const r = rowsToSystem(id, name, rows.filter((x) => x.hostname === host));
    if (!r) {
      console.warn(`WARN ${name}: nicht umsetzbar (keine Zeilen oder Pflichtfeld fehlt), übersprungen`);
      continue;
    }
    if (r.dropped.length) console.warn(`WARN ${name}: verworfen: ${r.dropped.join(', ')}`);
    fetched.push(r.system);
  }
  writeFileSync(OUT, JSON.stringify([...curated, ...fetched], null, 2) + '\n');
  console.log(`geschrieben: ${[...curated, ...fetched].map((s) => `${s.name} (${s.planets.length})`).join(', ')}`);
  if (process.argv.includes('--compare')) {
    for (const x of rows.filter((x) => x.hostname === 'TRAPPIST-1')) {
      const c = curated[0].planets.find((p) => p.id === `trappist-1${x.pl_letter}`);
      console.log(x.pl_name, 'P', x.pl_orbper, c?.periodDays, 'R', x.pl_rade, c?.radiusEarth, 'M', x.pl_bmasse, c?.massEarth, 'a', x.pl_orbsmax, c?.aAu, 'i', x.pl_orbincl, c?.inclinationDeg);
    }
  }
} finally {
  await vite.close();
}
