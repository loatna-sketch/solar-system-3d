// Ortsliste für die Homebase (ADR 0013, M16.4): GeoNames aus `all-the-cities`, Zeitzone aus `tz-lookup`.
// Aufruf: node scripts/build-places.mjs → public/data/sky/places.json
// Format: { tz: [IANA], places: [[Name, Land, Breite, Länge, Zeitzonen-Index, Einwohner in Tausend, zweiter Suchname?]] }
// nach Einwohnern absteigend: die Reihenfolge ist zugleich die Rangfolge der Suche.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const cities = require('all-the-cities');
const tzLookup = require('tz-lookup');

const MIN_DE_CH = 20_000;
const MIN_WORLD = 1_000_000;

/** Name im Datensatz → deutscher Name; der alte bleibt suchbar */
const GERMAN = {
  'Addis Ababa': 'Addis Abeba', Algiers: 'Algier', Baghdad: 'Bagdad', Beijing: 'Peking', Belgrade: 'Belgrad', Brussels: 'Brüssel',
  Bucharest: 'Bukarest', Cairo: 'Kairo', 'Cape Town': 'Kapstadt', Chelyabinsk: 'Tscheljabinsk', Copenhagen: 'Kopenhagen',
  Damascus: 'Damaskus', 'Dar es Salaam': 'Daressalam', Fribourg: 'Freiburg im Üechtland', 'Genève': 'Genf', Havana: 'Havanna',
  'Ho Chi Minh City': 'Ho-Chi-Minh-Stadt', 'Hong Kong': 'Hongkong', Jeddah: 'Dschidda', Kazan: 'Kasan', Kharkiv: 'Charkiw',
  Khartoum: 'Khartum', Kyiv: 'Kiew', Mecca: 'Mekka', 'Mexico City': 'Mexiko-Stadt', Milan: 'Mailand', Mogadishu: 'Mogadischu',
  Moscow: 'Moskau', Mosul: 'Mossul', Munich: 'München', 'Neuchâtel': 'Neuenburg', 'New York City': 'New York',
  'Nizhniy Novgorod': 'Nischni Nowgorod', Novosibirsk: 'Nowosibirsk', Prague: 'Prag', Pyongyang: 'Pjöngjang', Riyadh: 'Riad',
  Rome: 'Rom', 'Rostov-na-Donu': 'Rostow am Don', 'Saint Petersburg': 'Sankt Petersburg', Singapore: 'Singapur',
  'St. Martin of Tennengebirge': 'St. Martin am Tennengebirge', Tashkent: 'Taschkent', Tbilisi: 'Tiflis', Tehran: 'Teheran',
  Tokyo: 'Tokio', Tripoli: 'Tripolis', Vienna: 'Wien', Volgograd: 'Wolgograd', Warsaw: 'Warschau', Yekaterinburg: 'Jekaterinburg',
  Yerevan: 'Jerewan', Zulpich: 'Zülpich',
};

// `tz-lookup` rät an Grenzen das Nachbarland (Kufstein → Berlin): heute gleiche Uhrzeit, historisch nicht
const COUNTRY_ZONE = { AT: 'Europe/Vienna', LI: 'Europe/Vaduz', DE: 'Europe/Berlin', CH: 'Europe/Zurich' };
// seit 2022 eigene Zone, die `tz-lookup` nicht kennt; GeoNames-Id
const CITY_ZONE = { 4013708: 'America/Ciudad_Juarez' };

const STATES = {
  '01': 'Burgenland', '02': 'Kärnten', '03': 'Niederösterreich', '04': 'Oberösterreich', '05': 'Salzburg', '06': 'Steiermark',
  '07': 'Tirol', '08': 'Vorarlberg', '09': 'Wien',
};
const countryName = new Intl.DisplayNames(['de'], { type: 'region' });

const selected = cities
  .filter(
    (c) =>
      c.featureCode !== 'PPLX' && // Stadtteile
      (c.country === 'AT' || c.country === 'LI' || ((c.country === 'DE' || c.country === 'CH') && c.population >= MIN_DE_CH) || c.population >= MIN_WORLD),
  )
  .map((c) => {
    const [lon, lat] = c.loc.coordinates;
    const name = GERMAN[c.name] ?? c.name;
    return { name, alias: name === c.name ? null : c.name, country: c.country, state: c.adminCode, lat, lon, population: c.population, id: c.cityId };
  })
  .sort((a, b) => b.population - a.population || a.id - b.id);

/** Gleiche Namen bekommen den Zusatz aus `suffix`, bis alle verschieden sind */
function disambiguate(suffix) {
  const count = new Map();
  for (const p of selected) count.set(p.label, (count.get(p.label) ?? 0) + 1);
  for (const p of selected) if (count.get(p.label) > 1) p.label = `${p.label} ${suffix(p)}`;
}
const degrees = (value, positive, negative) => `${Math.abs(value).toFixed(1).replace('.', ',')}° ${value < 0 ? negative : positive}`;
for (const p of selected) p.label = p.name;
disambiguate((p) => `(${(p.country === 'AT' && STATES[p.state]) || countryName.of(p.country)})`);
disambiguate((p) => `${degrees(p.lat, 'N', 'S')} ${degrees(p.lon, 'O', 'W')}`);

const zones = [];
const round = (value) => Math.round(value * 100) / 100 + 0;
const places = selected.map((p) => {
  const zone = CITY_ZONE[p.id] ?? COUNTRY_ZONE[p.country] ?? tzLookup(p.lat, p.lon);
  let index = zones.indexOf(zone);
  if (index < 0) index = zones.push(zone) - 1;
  const row = [p.label, p.country, round(p.lat), round(p.lon), index, Math.round(p.population / 1000)];
  if (p.alias) row.push(p.alias);
  return row;
});

const out = new URL('../public/data/sky/places.json', import.meta.url);
mkdirSync(new URL('.', out), { recursive: true });
writeFileSync(out, `{"tz":${JSON.stringify(zones)},"places":[\n${places.map((p) => JSON.stringify(p)).join(',\n')}\n]}\n`);
console.log(`${places.length} Orte, ${zones.length} Zeitzonen`);
