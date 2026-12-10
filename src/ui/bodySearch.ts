/** Reine Logik der Körpersuche (ADR 0003, Nachtrag „Suche“). */

import type { TreeBody } from './bodyTree';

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
 * Gibt `SearchHit[]` zurück, damit weitere Quellen (z. B. Asteroiden, M6.5b) dahinter angehängt werden können.
 */
export function searchBodies(query: string, bodies: TreeBody[], limit = MAX_HITS): SearchHit[] {
  const q = normalize(query);
  if (!q) return [];
  const prefix: SearchHit[] = [];
  const partial: SearchHit[] = [];
  for (const b of bodies) {
    const keys = [normalize(b.name), normalize(b.id)];
    const hit: SearchHit = { id: b.id, label: hitLabel(b, bodies) };
    if (keys.some((k) => k.startsWith(q))) prefix.push(hit);
    else if (keys.some((k) => k.includes(q))) partial.push(hit);
  }
  return [...prefix, ...partial].slice(0, limit);
}

function hitLabel(b: TreeBody, bodies: TreeBody[]): string {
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
