// Daten für den Himmel (ADR 0013, M16.5/M16.6/M16.10) aus `d3-celestial` (BSD-3-Clause). Aufruf: node scripts/build-sky.mjs
// public/data/sky/stars.json: 5044 Sterne bis 6 mag, { stars: [RA, Dec (J2000, Grad), mag, B−V, …], names: [[Stern-Index, Name], …] (≤ 2 mag) }
// public/data/sky/constellations.json: 88 Sternbilder, { lines: [[RA, Dec, RA, Dec, …] je Linienzug], labels: [[RA, Dec, Name], …] (89, Schlange zweimal) }
// public/data/sky/extras.json: Deep-Sky-Objekte mit bloßem Auge, { dsos: [[RA, Dec, mag, Name], …] }
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const NAMED_MAX_MAG = 2;
/** Hipparcos-Nummer des Polarsterns: immer benannt, auch wenn er unter die Grenze fiele (M16.10) */
const POLARIS_HIP = 11767;
/**
 * Auswahl M16.10: Einträge aus `dsos.6.json` (Positionen) und `dsonames.json`; mehrere Einträge werden gemittelt.
 * Deutsche Namen wie im Katalog, außer Orionnebel (ohne Bindestrich) und Praesepe (statt „Krippe“).
 */
const DSOS = [
  { ids: ['NGC 224'], name: 'Andromeda-Galaxie' },
  { ids: ['NGC 1976'], name: 'Orionnebel' },
  { ids: ['M 45'], name: 'Plejaden' },
  { ids: ['NGC 2632'], name: 'Praesepe' },
  { ids: ['NGC 869', 'NGC 884'], name: 'Doppelsternhaufen im Perseus', mag: 3.1 },
];
/** Kein Katalogobjekt: Ursprung der galaktischen Koordinaten (l = b = 0, J2000); mag nur für die Dämmerung */
const GALACTIC_CENTER = [266.405, -28.936, 5, 'Galaktisches Zentrum'];
/** Deutsche bzw. eingedeutschte Sternnamen; alle übrigen heißen wie im Katalog */
const GERMAN_STAR_NAMES = {
  Vega: 'Wega',
  Arcturus: 'Arktur',
  Betelgeuse: 'Beteigeuze',
  Procyon: 'Prokyon',
  Capella: 'Kapella',
  Altair: 'Atair',
  Castor: 'Kastor',
  Polaris: 'Polarstern',
};
/** B−V, wo der Katalog keines hat: sonnenähnlich weiß */
const DEFAULT_BV = 0.6;

const require = createRequire(import.meta.url);
const data = join(dirname(require.resolve('d3-celestial/package.json')), 'data');
const read = (file) => JSON.parse(readFileSync(join(data, file), 'utf8'));
const round = (v) => Math.round(v * 1000) / 1000;
/** [Länge −180…180, Dec] → [RA 0…360, Dec] */
const equatorial = ([lon, dec]) => [round((lon + 360) % 360), round(dec)];

const catalog = read('stars.6.json').features;
const starNames = read('starnames.json');

const stars = [];
const names = [];
catalog.forEach(({ id, geometry, properties }, index) => {
  const bv = properties.bv === '' || properties.bv === undefined ? DEFAULT_BV : Number(properties.bv);
  stars.push(...equatorial(geometry.coordinates), properties.mag, round(bv));
  const name = starNames[id]?.name;
  if ((properties.mag <= NAMED_MAX_MAG || id === POLARIS_HIP) && name) names.push([index, GERMAN_STAR_NAMES[name] ?? name]);
});

mkdirSync('public/data/sky', { recursive: true });
writeFileSync('public/data/sky/stars.json', `${JSON.stringify({ stars, names })}\n`);
console.log(`${catalog.length} Sterne, ${names.length} Namen`);

const lines = read('constellations.lines.json').features.flatMap(({ geometry }) => geometry.coordinates.map((line) => line.flatMap(equatorial)));
const labels = read('constellations.json').features.map(({ geometry, properties }) => [...equatorial(geometry.coordinates), properties.de.replace(/\s+/g, ' ')]);
writeFileSync('public/data/sky/constellations.json', `${JSON.stringify({ lines, labels })}\n`);
console.log(`${labels.length} Sternbild-Namen, ${lines.length} Linienzüge`);

const dsoCatalog = new Map(read('dsos.6.json').features.map((f) => [f.id, f]));
const mean = (values) => round(values.reduce((sum, v) => sum + v, 0) / values.length);
const dsos = DSOS.map(({ ids, name, mag }) => {
  const entries = ids.map((id) => {
    const entry = dsoCatalog.get(id);
    if (!entry) throw new Error(`Deep-Sky-Objekt fehlt im Katalog: ${id}`);
    return entry;
  });
  const [ra, dec] = [0, 1].map((i) => mean(entries.map((e) => equatorial(e.geometry.coordinates)[i])));
  return [ra, dec, mag ?? Number(entries[0].properties.mag), name];
});
writeFileSync('public/data/sky/extras.json', `${JSON.stringify({ dsos: [...dsos, GALACTIC_CENTER] })}\n`);
console.log(`${dsos.length + 1} Deep-Sky-Objekte`);
