// Sternkatalog für den Himmel (ADR 0013, M16.5): `d3-celestial` (BSD-3-Clause), 5044 Sterne bis 6 mag.
// Aufruf: node scripts/build-sky.mjs → public/data/sky/stars.json
// Format: { stars: [RA, Dec (J2000, Grad), mag, B−V, …], names: [[Stern-Index, Name], …] (≤ 2 mag) }
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const NAMED_MAX_MAG = 2;
/** B−V, wo der Katalog keines hat: sonnenähnlich weiß */
const DEFAULT_BV = 0.6;

const require = createRequire(import.meta.url);
const data = join(dirname(require.resolve('d3-celestial/package.json')), 'data');
const read = (file) => JSON.parse(readFileSync(join(data, file), 'utf8'));
const round = (v) => Math.round(v * 1000) / 1000;

const catalog = read('stars.6.json').features;
const starNames = read('starnames.json');

const stars = [];
const names = [];
catalog.forEach(({ id, geometry, properties }, index) => {
  const [lon, dec] = geometry.coordinates;
  const bv = properties.bv === '' || properties.bv === undefined ? DEFAULT_BV : Number(properties.bv);
  stars.push(round((lon + 360) % 360), round(dec), properties.mag, round(bv));
  const name = starNames[id]?.name;
  if (properties.mag <= NAMED_MAX_MAG && name) names.push([index, name]);
});

mkdirSync('public/data/sky', { recursive: true });
writeFileSync('public/data/sky/stars.json', `${JSON.stringify({ stars, names })}\n`);
console.log(`${catalog.length} Sterne, ${names.length} Namen`);
