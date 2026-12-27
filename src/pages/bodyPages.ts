/**
 * Statische Körper-Seiten für die Suche (ADR 0012, M15.2): HTML und Sitemap nur aus den Daten des Repos,
 * die Werte kommen aus denselben Funktionen wie das Info-Panel. Geschrieben von scripts/build-pages.mjs nach `vite build`.
 */
import { bodies, comets, cometToBody, type BodyData } from '../data/bodies';
import { factFor } from '../data/facts';
import { craftRows, encounterLabel, infoRows, satelliteInfo, satelliteRows, type InfoRow } from '../ui/infoPanel';
import { displayEncounters, type SpacecraftIndexEntry } from '../scene/spacecraft';
import type { Satellite, SatelliteEntry } from '../sim/satellites';
import type { SpacecraftTrack } from '../sim/spacecraft';
import craftIndex from '../../public/data/spacecraft/index.json';
import satelliteIndex from '../../public/data/satellites/index.json';

export const SITE = 'https://loatna-sketch.github.io/solar-system-3d/';
const IMAGE = `${SITE}og-image.jpg`;
const MAX_DESCRIPTION = 160;

const tracks = import.meta.glob<SpacecraftTrack>('../../public/data/satellites/!(index).json', { eager: true, import: 'default' });

export interface Page {
  id: string;
  /** Pfad unter der Site-Wurzel, z. B. `k/mars/` */
  path: string;
  title: string;
  description: string;
  html: string;
}

/** Inhalt eines Objekts vor dem Rendern */
interface Entry {
  id: string;
  name: string;
  /** Kurzbezeichnung für den Titel */
  kind: string;
  /** Sätze als fertiges HTML (Namen escaped, Links relativ) */
  sentences: string[];
  rows: InfoRow[];
  source: string;
}

const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const link = (b: { id: string; name: string }): string => `<a href="../${b.id}/">${escapeHtml(b.name)}</a>`;
/** „a, b und c“ */
const list = (items: string[]): string => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} und ${items.at(-1)}`);
/** Namen, die im Satz einen Artikel brauchen */
const ARTICLES: Record<string, 'die' | 'der'> = { sun: 'die', earth: 'die', moon: 'der', iss: 'die' };
/** „Die Erde“ am Satzanfang, „die Erde“ im Satz (`html` = Name oder Link) */
const named = (id: string, html: string, start = false): string => {
  const article = ARTICLES[id];
  if (!article) return html;
  return `${start ? article[0]!.toUpperCase() + article.slice(1) : article} ${html}`;
};
/** Einheiten der Panel-Werte für den Fließtext ausschreiben */
const spell = (value: string): string => value.replace(/ d\b/, ' Tage').replace(/ a\b/, ' Jahre').replace(/ h\b/, ' Stunden');

const allBodies: BodyData[] = [...bodies, ...comets.map(cometToBody)];
const HORIZONS_SOURCE = 'Bahndaten: JPL Horizons (ssd.jpl.nasa.gov).';
const ORBIT_SOURCE = 'Bahnen: JPL (Approximate Positions of the Planets bzw. Horizons)';
const BODY_SOURCE = `${ORBIT_SOURCE}; Radius und Rotation: JPL und IAU.`;
const spinSourced = (source: string): string => `${ORBIT_SOURCE}; Radius: JPL und IAU; Rotation: ${source}.`;

function intro(body: BodyData, parent: BodyData | undefined): string {
  const name = escapeHtml(body.name);
  const subject = named(body.id, name, true);
  if (body.type === 'star') return `${subject} ist der Stern im Zentrum unseres Sonnensystems.`;
  if (body.id === 'moon') return `${subject} ist der Mond der ${link(parent!)}.`;
  if (parent) return `${subject} ist ein Mond von ${link(parent)}.`;
  const kind = { planet: 'ein Planet', dwarf: 'ein Zwergplanet', comet: 'ein Komet', moon: 'ein Mond' }[body.type];
  return `${subject} ist ${kind} unseres Sonnensystems.`;
}

function bodyEntry(body: BodyData): Entry {
  const parent = bodies.find((b) => b.id === body.parent);
  // ohne Positionen und Zeit liefert das Panel genau die zeitunabhängigen Zeilen
  // Die Mond-Inklinationen gelten zur Ekliptik, nicht wie üblich zum Äquator des Planeten.
  const rows = infoRows(body, new Map(), allBodies)
    .map((r) => (parent && r.key === 'i' ? { ...r, label: `${r.label} (zur Ekliptik)` } : r));
  const value = (key: string) => rows.find((r) => r.key === key)?.value;
  const sentences = [intro(body, parent)];
  sentences.push(body.comet ? `Der Kern hat einen Radius von ${value('radius')!.replace('≈', 'etwa')}.` : `Der mittlere Radius beträgt ${value('radius')}.`);
  const period = value('period');
  if (period) {
    const center = parent ? named(parent.id, escapeHtml(parent.name)) : 'die Sonne';
    sentences.push(`Ein Umlauf um ${center} dauert ${spell(period)}; die große Halbachse der Bahn misst ${value('a')}.`);
  }
  const day = value('day');
  if (day === 'gebunden') sentences.push(`Die Rotation ist gebunden: ${named(body.id, escapeHtml(body.name), true)} dreht sich einmal je Umlauf.`);
  else if (day === 'chaotisch') sentences.push(`Die Rotation ist chaotisch: ${named(body.id, escapeHtml(body.name), true)} taumelt ohne feste Periode.`);
  else if (day) sentences.push(`Eine Drehung um die eigene Achse (Sterntag) dauert ${spell(day.replace(', rückläufig', ''))}${day.endsWith('rückläufig') ? ' und ist rückläufig' : ''}.`);
  const moons = bodies.filter((b) => b.parent === body.id);
  if (moons.length) {
    const count = moons.length === 1 ? 'kreist ein Mond' : `kreisen ${moons.length} Monde`;
    sentences.push(`In der Simulation ${count} um ${named(body.id, escapeHtml(body.name))}: ${list(moons.map(link))}.`);
  }
  if (body.type === 'star') {
    const count = (type: BodyData['type']) => bodies.filter((b) => b.type === type).length;
    sentences.push(`Um sie kreisen in der Simulation ${count('planet')} Planeten, ${count('dwarf')} Zwergplaneten und ${comets.length} Kometen.`);
  }
  const comet = comets.find((c) => c.id === body.id);
  return {
    id: body.id,
    name: body.name,
    kind: body.id === 'moon' ? 'Mond der Erde' : rows[0]!.value,
    sentences,
    rows,
    source: comet ? `${comet.source}.` : body.spinSource ? spinSourced(body.spinSource) : BODY_SOURCE,
  };
}

function craftEntry(craft: SpacecraftIndexEntry): Entry {
  // Zeitabhängige Zeilen (Entfernungen, Lichtlaufzeit, Tempo) entfallen
  const rows = craftRows({ id: craft.id, name: craft.name, startJd: craft.startJd, sunAu: 0, earthAu: 0, lightHours: 0, speedKmS: 0, encounters: [] }).filter((r) =>
    ['type', 'start', 'model'].includes(r.key),
  );
  const start = rows.find((r) => r.key === 'start')!.value;
  const encounters = displayEncounters(craft).map((e) => {
    const body = bodies.find((b) => b.id === e.body)!;
    return { body, label: encounterLabel(body.name, e.arrivalJd, e.closestKm) };
  });
  const sentences = [`${escapeHtml(craft.name)} ist eine Raumsonde, gestartet am ${start}.`];
  if (encounters.length) {
    sentences.push(`Die Simulation zeigt ihre ${encounters.length === 1 ? 'Begegnung' : 'Begegnungen'} mit ${list([...new Set(encounters.map((e) => link(e.body)))])}.`);
  }
  sentences.push('Die Bahn stammt aus Daten von JPL Horizons; Entfernung, Lichtlaufzeit und Geschwindigkeit zeigt die Simulation für den gewählten Zeitpunkt.');
  return {
    id: craft.id,
    name: craft.name,
    kind: 'Raumsonde',
    sentences,
    rows: [...rows, ...encounters.map((e, i) => ({ key: `encounter${i}`, label: 'Begegnung', value: e.label }))],
    source: HORIZONS_SOURCE,
  };
}

function satelliteEntry(entry: SatelliteEntry): Entry {
  const sat: Satellite = entry.source === 'track' ? { ...entry, track: tracks[`../../public/data/satellites/${entry.id}.json`]! } : entry;
  const info = satelliteInfo(sat, sat.startJd, [0, 0, 0])!;
  // Geschwindigkeit und Entfernungen hängen vom Zeitpunkt ab
  const rows = satelliteRows(info).filter((r) => ['type', 'start', 'height', 'period', 'orbit', 'place', 'operation', 'model'].includes(r.key));
  const value = (key: string) => rows.find((r) => r.key === key)?.value;
  const name = escapeHtml(sat.name);
  const earth = link(bodies.find((b) => b.id === 'earth')!);
  const subject = named(sat.id, name, true);
  const sentences = [`${subject} ist ${sat.kind === 'station' ? 'eine Raumstation' : 'ein Weltraumteleskop'}, gestartet am ${value('start')}.`];
  if (sat.source === 'elements') {
    sentences.push(`${subject} umkreist die ${earth} in ${value('height')} Höhe.`);
    sentences.push(`Ein Umlauf dauert ${spell(value('period')!)}.`);
    sentences.push('Die Simulation nutzt eine mittlere Bahn von 2025/26, der Ort ist nur ungefähr.');
  } else {
    sentences.push(`Der Einsatzort ${value('operation') ? 'war' : 'ist'} der Lagrange-Punkt L2 des Systems Sonne–${earth}.`);
    if (value('operation')) sentences.push(`${subject} war ${value('operation')} in Betrieb und ist abgeschaltet.`);
    else sentences.push('Entfernung und Lichtlaufzeit zeigt die Simulation für den gewählten Zeitpunkt.');
  }
  return { id: sat.id, name: sat.name, kind: rows[0]!.value, sentences, rows, source: HORIZONS_SOURCE };
}

/** Sätze ohne Markup, so viele ganze wie in die Meta-Description passen */
function describe(sentences: string[]): string {
  const plain = sentences.map((s) => s.replace(/<[^>]+>/g, ''));
  let out = plain[0]!;
  for (const s of plain.slice(1)) {
    if (out.length + 1 + s.length > MAX_DESCRIPTION) break;
    out += ` ${s}`;
  }
  return out;
}

const STYLE =
  'body{margin:0 auto;max-width:40rem;padding:2rem 1rem;font:1rem/1.6 system-ui,sans-serif;background:#05070d;color:#e8ecf4}' +
  'a{color:#8ab4ff}dl{display:grid;grid-template-columns:auto 1fr;gap:.3rem 1rem}dt{color:#9aa4b8}dd{margin:0}' +
  '.go{display:inline-block;padding:.6rem 1rem;border:1px solid #8ab4ff;border-radius:.4rem}footer{color:#9aa4b8;font-size:.85rem}';

function render(e: Entry): Page {
  const path = `k/${e.id}/`;
  const title = `${e.name} – ${e.kind} | Sonnensystem 3D`;
  // `describe` arbeitet auf escaptem Text: nicht noch einmal escapen
  const description = describe(e.sentences);
  const t = escapeHtml(title);
  const url = SITE + path;
  const fact = factFor(e.id);
  const factHtml = fact
    ? `<h2>Wusstest du?</h2>\n<p>${escapeHtml(fact.de)} <a href="${escapeHtml(fact.source)}">Quelle</a></p>\n`
    : '';
  const html = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${IMAGE}">
<meta name="twitter:card" content="summary_large_image">
<style>${STYLE}</style>
</head>
<body>
<p><a href="../../">← Sonnensystem 3D</a></p>
<main>
<h1>${escapeHtml(e.name)}</h1>
<p>${e.sentences.join(' ')}</p>
<p><a class="go" href="../../?focus=${e.id}">In der Simulation ansehen</a></p>
<dl>
${e.rows.map((r) => `<dt>${escapeHtml(r.label)}</dt><dd>${escapeHtml(r.value)}</dd>`).join('\n')}
</dl>
${factHtml}</main>
<footer><p>Quelle: ${escapeHtml(e.source)}</p></footer>
</body>
</html>
`;
  return { id: e.id, path, title, description, html };
}

export function buildPages(): Page[] {
  return [
    ...allBodies.map(bodyEntry),
    ...(craftIndex.spacecraft as SpacecraftIndexEntry[]).map(craftEntry),
    ...(satelliteIndex.satellites as unknown as SatelliteEntry[]).map(satelliteEntry),
  ].map(render);
}

export function buildSitemap(pages: readonly Page[]): string {
  const urls = [SITE, ...pages.map((p) => SITE + p.path)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>\n    <loc>${u}</loc>\n  </url>`).join('\n')}
</urlset>
`;
}
