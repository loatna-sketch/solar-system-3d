/** Reine Logik der Körpersuche (ADR 0003, Nachtrag „Suche“). */

import { asteroidId, type BeltData } from '../sim/belt';
import type { TreeBody } from './bodyTree';

/** Teil des Gürtels, den die Suche braucht */
export type BeltIndex = Pick<BeltData, 'count' | 'num' | 'name'>;

export const MAX_HITS = 8;

export interface SearchHit {
  id: string;
  /** Anzeigetext; Monde als „Name · Elternkörper“ */
  label: string;
}

/** Kleinschreibung ohne Diakritika (NFD), Ränder abgeschnitten */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/**
 * Treffer über `name` und `id`: Präfix-Treffer vor Teilstring-Treffern, darin die Reihenfolge von `bodies`.
 * Leere Eingabe (auch nur Leerzeichen) ergibt keine Treffer. Höchstens `limit` (Standard 8).
 * Raumsonden (`type: 'spacecraft'`, „Voyager 1 · Raumsonde“) stehen nach allen übrigen Körpern (M8.3).
 * Danach die Satelliten („James Webb (JWST) · Weltraumteleskop“, ADR 0011).
 * Mit `belt` folgen nach allen Körpern die Asteroiden (Name, Nummer oder „Nummer Name“; Präfix vor Teilstring, Nummernfolge); die Obergrenze gilt gemeinsam.
 */
export function searchBodies(query: string, bodies: TreeBody[], limit = MAX_HITS, belt?: BeltIndex | null): SearchHit[] {
  const q = normalize(query);
  if (!q) return [];
  // je Klasse (Körper, Sonden, Satelliten) erst Präfix-, dann Teilstring-Treffer
  const buckets: SearchHit[][] = [[], [], [], [], [], []];
  for (const b of bodies) {
    const keys = [normalize(b.name), normalize(b.id)];
    const rank = b.type === 'spacecraft' ? 2 : b.type === 'satellite' ? 4 : 0;
    const miss = keys.some((k) => k.startsWith(q)) ? 0 : keys.some((k) => k.includes(q)) ? 1 : null;
    if (miss !== null) buckets[rank + miss].push({ id: b.id, label: hitLabel(b, bodies) });
  }
  const hits = buckets.flat().slice(0, limit);
  return belt && hits.length < limit ? [...hits, ...searchBelt(q, belt, limit - hits.length)] : hits;
}

/**
 * Suche nur über wählbare Körper (Sandbox, M8.6): nicht wählbare Körper und Treffer fallen weg.
 * Ist etwas eingeschränkt, bleibt der Gürtel ungesucht – Asteroiden sind dann nie wählbar (spart den Scan pro Taste).
 */
export function searchSelectable(query: string, bodies: TreeBody[], belt: BeltIndex | null, isSelectable: (id: string) => boolean): SearchHit[] {
  const listed = bodies.filter((b) => isSelectable(b.id));
  const restricted = listed.length < bodies.length;
  return searchBodies(query, listed, MAX_HITS, restricted ? null : belt).filter((h) => isSelectable(h.id));
}

function searchBelt(q: string, belt: BeltIndex, limit: number): SearchHit[] {
  const prefix: SearchHit[] = [];
  const partial: SearchHit[] = [];
  for (let i = 0; i < belt.count && prefix.length < limit; i++) {
    const num = String(belt.num[i]);
    const name = normalize(belt.name[i]);
    const keys = name ? [name, num, `${num} ${name}`] : [num];
    const target = keys.some((k) => k.startsWith(q)) ? prefix : partial.length < limit && keys.some((k) => k.includes(q)) ? partial : null;
    target?.push({ id: asteroidId(belt.num[i]), label: `${belt.name[i] ? `${belt.num[i]} ${belt.name[i]}` : num} · Asteroid` });
  }
  return [...prefix, ...partial].slice(0, limit);
}

function hitLabel(b: TreeBody, bodies: TreeBody[]): string {
  if (b.type === 'spacecraft') return `${b.name} · Raumsonde`;
  if (b.type === 'satellite') return `${b.name} · ${b.kind === 'station' ? 'Raumstation' : 'Weltraumteleskop'}`;
  const parent = b.parent ? bodies.find((p) => p.id === b.parent) : undefined;
  return parent ? `${b.name} · ${parent.name}` : b.name;
}

/** Markierter Treffer nach ↑ (dir = -1) / ↓ (dir = 1), zyklisch; 0 ohne Treffer */
export function moveHighlight(index: number, dir: 1 | -1, count: number): number {
  return count === 0 ? 0 : (index + dir + count) % count;
}

export type SearchKeyAction = { type: 'move'; dir: 1 | -1 } | { type: 'choose' } | { type: 'clear' } | null;

/** Tastenbelegung im Suchfeld: ↑/↓ wechseln, Enter wählt (nur mit Treffer), Esc leert und verlässt das Feld */
export function searchKey(key: string, hitCount: number): SearchKeyAction {
  if (key === 'ArrowDown') return { type: 'move', dir: 1 };
  if (key === 'ArrowUp') return { type: 'move', dir: -1 };
  if (key === 'Enter') return hitCount > 0 ? { type: 'choose' } : null;
  if (key === 'Escape') return { type: 'clear' };
  return null;
}
