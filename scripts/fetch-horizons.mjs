// Einmalig ausführen: node scripts/fetch-horizons.mjs [bodies|moons|moon-theory|sky]
// (hinter einem HTTP-Proxy: NODE_USE_ENV_PROXY=1 voranstellen)
// bodies: heliozentrische Positionsvektoren (ekliptikal J2000, AU, TDB) aus JPL Horizons → horizons.json (src/sim/kepler.test.ts).
// moon-theory: 120 geozentrische Mondvektoren 1950–2050 (Schritt 304,5 d, wechselnde Mondphase) → horizons-moon-theory.json (src/sim/moon.test.ts, M10.5).
// moons: planetozentrische Vektoren der Monde (Zentrum 500@<Elternkörper>) sowie Erde (399) und Pluto (999) heliozentrisch
//        → horizons-moons.json (src/sim/system.test.ts). Die CI nutzt nur die committeten Fixtures.
// sky: Azimut/Höhe (AIRLESS, UT) von 9 Körpern für 3 Orte → horizons-sky.json (src/sim/sky.test.ts, ADR 0013).
import { writeFileSync } from 'node:fs';
import { MOONS, PARENT_CENTER } from './fetch-elements.mjs';

// Horizons-IDs: Merkur/Venus = Planet, Erde = Erde-Mond-Baryzentrum, Mars–Neptun = Systembaryzentrum
// (passend zu den Elementen aus JPL "Approximate Positions of the Planets", Tabelle 1)
const BODIES = { mercury: '199', venus: '299', earth: '3', mars: '4', jupiter: '5', saturn: '6', uranus: '7', neptune: '8' };
// Zwergplaneten (Pluto = Systembaryzentrum, passend zu fetch-elements.mjs)
const DWARFS = { ceres: '1;', pluto: '9', eris: '136199;', haumea: '136108;', makemake: '136472;' };
// 1850-01-01, 1950-01-01, J2000.0, 2025-01-01, 2050-01-01 (JD TDB)
const JDS = [2396758.5, 2433282.5, 2451545.0, 2460676.5, 2469807.5];

// Mond-Fixture: 1950, J2000, 2025, 2050 (Dysnomia nur 2000–2030 in Horizons)
const MOON_JDS = [2433282.5, 2451545.0, 2460676.5, 2469807.5];
const DYSNOMIA_JDS = [2451545.0, 2460676.5];

const params = (command, center, jds) =>
  new URLSearchParams({
    format: 'json',
    COMMAND: `'${command}'`,
    EPHEM_TYPE: 'VECTORS',
    CENTER: `'${center}'`,
    REF_PLANE: 'ECLIPTIC',
    REF_SYSTEM: 'ICRF',
    OUT_UNITS: 'AU-D',
    VEC_TABLE: '1',
    CSV_FORMAT: 'YES',
    TLIST_TYPE: 'JD',
    TLIST: jds.map((jd) => `'${jd}'`).join(' '),
  });

async function fetchSamples(id, command, center, jds) {
  const res = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${params(command, center, jds)}`);
  if (!res.ok) throw new Error(`${id}: HTTP ${res.status}`);
  const { result } = await res.json();
  const block = result.split('$$SOE')[1]?.split('$$EOE')[0];
  if (!block) throw new Error(`${id}: keine Daten\n${result}`);
  return block.trim().split('\n').map((line) => {
    const [jd, , x, y, z] = line.split(',').map((s) => s.trim());
    return { id, jd: Number(jd), x: Number(x), y: Number(y), z: Number(z) };
  });
}

// Himmel von der Erde (M16.1): Zeitpunkte JD UT, Orte als Länge (Ost positiv) und Breite
const SKY_JDS = [2433282.6, 2451545.3, 2460676.7, 2461400.4, 2461500.9, 2469807.6];
const SKY_SITES = { greenwich: { lon: 0, lat: 51.4779 }, capetown: { lon: 18.4775, lat: -33.9344 }, equator: { lon: -78.45, lat: 0 } };
const SKY_BODIES = { sun: '10', moon: '301', mercury: '199', venus: '299', mars: '499', jupiter: '599', saturn: '699', uranus: '799', neptune: '899' };

async function fetchHorizontal(id, command, site, { lon, lat }) {
  const query = new URLSearchParams({
    format: 'json',
    COMMAND: `'${command}'`,
    EPHEM_TYPE: 'OBSERVER',
    CENTER: `'coord@399'`,
    COORD_TYPE: 'GEODETIC',
    SITE_COORD: `'${lon},${lat},0'`,
    QUANTITIES: `'4'`,
    APPARENT: 'AIRLESS',
    TIME_TYPE: 'UT',
    ANG_FORMAT: 'DEG',
    CAL_FORMAT: 'JD',
    CSV_FORMAT: 'YES',
    TLIST_TYPE: 'JD',
    TLIST: SKY_JDS.map((jd) => `'${jd}'`).join(' '),
  });
  const res = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${query}`);
  if (!res.ok) throw new Error(`${id}/${site}: HTTP ${res.status}`);
  const { result } = await res.json();
  const block = result.split('$$SOE')[1]?.split('$$EOE')[0];
  if (!block) throw new Error(`${id}/${site}: keine Daten\n${result}`);
  // Spalten: JD, Sonnen-Flag, Mond-Flag, Azimut, Höhe
  return block.trim().split('\n').map((line) => {
    const [jd, , , az, alt] = line.split(',').map((s) => s.trim());
    return { id, site, jd: Number(jd), az: Number(az), alt: Number(alt) };
  });
}

const write = (name, out) => writeFileSync(new URL(`../src/sim/__fixtures__/${name}`, import.meta.url), JSON.stringify(out, null, 2) + '\n');
const mode = process.argv[2] ?? 'all';

if (mode === 'all' || mode === 'bodies') {
  const out = { source: 'JPL Horizons, heliocentric ecliptic J2000, AU, TDB', samples: [] };
  const ALL = { ...BODIES, ...DWARFS };
  for (const [id, command] of Object.entries(ALL)) out.samples.push(...(await fetchSamples(id, command, '500@10', JDS)));
  if (out.samples.length !== Object.keys(ALL).length * JDS.length) throw new Error('Unvollständige Daten');
  write('horizons.json', out);
  console.log(`OK: ${out.samples.length} Samples`);
}

if (mode === 'moon-theory') {
  const jds = Array.from({ length: 120 }, (_, k) => 2433282.5 + k * 304.5);
  const out = { source: 'JPL Horizons, Mond (301) relativ zur Erde (500@399), ecliptic J2000, AU, TDB', samples: [] };
  for (let i = 0; i < jds.length; i += 30) out.samples.push(...(await fetchSamples('moon', '301', '500@399', jds.slice(i, i + 30))));
  if (out.samples.length !== jds.length) throw new Error('Unvollständige Daten');
  write('horizons-moon-theory.json', out);
  console.log(`OK: ${out.samples.length} Samples`);
}

if (mode === 'all' || mode === 'moons') {
  const out = {
    source: 'JPL Horizons, ecliptic J2000, AU, TDB; Monde relativ zum Elternkörper (500@<Eltern>), earth (399) und pluto (999) heliozentrisch',
    samples: [],
  };
  for (const [id, , command, parent, , , opts = {}] of MOONS) {
    out.samples.push(...(await fetchSamples(id, command, `500@${opts.center ?? PARENT_CENTER[parent]}`, id === 'dysnomia' ? DYSNOMIA_JDS : MOON_JDS)));
  }
  out.samples.push(...(await fetchSamples('earth', '399', '500@10', MOON_JDS)));
  out.samples.push(...(await fetchSamples('pluto', '999', '500@10', MOON_JDS)));
  write('horizons-moons.json', out);
  console.log(`OK: ${out.samples.length} Samples`);
}

if (mode === 'sky') {
  const out = { source: 'JPL Horizons, Azimut (N über O)/Höhe topozentrisch, AIRLESS, Grad, UT', sites: SKY_SITES, samples: [] };
  for (const [site, coords] of Object.entries(SKY_SITES)) {
    for (const [id, command] of Object.entries(SKY_BODIES)) out.samples.push(...(await fetchHorizontal(id, command, site, coords)));
  }
  const expected = Object.keys(SKY_SITES).length * Object.keys(SKY_BODIES).length * SKY_JDS.length;
  if (out.samples.length !== expected || out.samples.some((s) => !Number.isFinite(s.az) || !Number.isFinite(s.alt))) {
    throw new Error('Unvollständige Daten');
  }
  write('horizons-sky.json', out);
  console.log(`OK: ${out.samples.length} Samples`);
}
