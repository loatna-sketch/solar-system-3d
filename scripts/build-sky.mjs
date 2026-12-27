// Daten für den Himmel (ADR 0013, M16.5/M16.6) aus `d3-celestial` (BSD-3-Clause). Aufruf: node scripts/build-sky.mjs
// public/data/sky/stars.json: 5044 Sterne bis 6 mag, { stars: [RA, Dec (J2000, Grad), mag, B−V, …], names: [[Stern-Index, Name], …] (≤ 2 mag) }
// public/data/sky/constellations.json: 88 Sternbilder, { lines: [[RA, Dec, RA, Dec, …] je Linienzug], labels: [[RA, Dec, Name], …] (89, Schlange zweimal) }
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const NAMED_MAX_MAG = 2;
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
  if (properties.mag <= NAMED_MAX_MAG && name) names.push([index, GERMAN_STAR_NAMES[name] ?? name]);
});

mkdirSync('public/data/sky', { recursive: true });
writeFileSync('public/data/sky/stars.json', `${JSON.stringify({ stars, names })}\n`);
console.log(`${catalog.length} Sterne, ${names.length} Namen`);

const lines = read('constellations.lines.json').features.flatMap(({ geometry }) => geometry.coordinates.map((line) => line.flatMap(equatorial)));
const labels = read('constellations.json').features.map(({ geometry, properties }) => [...equatorial(geometry.coordinates), properties.de.replace(/\s+/g, ' ')]);
writeFileSync('public/data/sky/constellations.json', `${JSON.stringify({ lines, labels })}\n`);
console.log(`${labels.length} Sternbild-Namen, ${lines.length} Linienzüge`);
