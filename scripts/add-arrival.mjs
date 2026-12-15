// Einmalig: node scripts/add-arrival.mjs   (ADR 0005, Nachtrag M8.9)
// Ergänzt `arrivalJd` je Begegnung in public/data/spacecraft/index.json aus den committeten Bahndateien (ohne Netz).
import { readFileSync, writeFileSync } from 'node:fs';
import { arrivalJd, sectionRows } from './arrival.mjs';

const dir = new URL('../public/data/spacecraft/', import.meta.url);
const index = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8'));
for (const sc of index.spacecraft) {
  const track = JSON.parse(readFileSync(new URL(`${sc.id}.json`, dir), 'utf8'));
  sc.encounters = sc.encounters.map(({ body, start, end, closestJd, closestKm }) => {
    const arrival = arrivalJd(sectionRows(track, body, start, end), closestJd);
    if (arrival !== closestJd) console.log(`${sc.id}/${body}: arrivalJd ${arrival} (closestJd ${closestJd})`);
    return { body, start, end, closestJd, arrivalJd: arrival, closestKm };
  });
}
writeFileSync(new URL('index.json', dir), JSON.stringify(index, null, 1) + '\n');
