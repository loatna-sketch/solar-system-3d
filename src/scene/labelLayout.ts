/** Label-Declutter (ADR 0004, M7.4): überlappende Labels nach Priorität ausblenden. Rein 2D, ohne Three.js. */
import type { BodyType } from '../data/bodies';

/** Rand um jedes Labelrechteck in px (je Seite) */
export const LABEL_MARGIN = 4;

export interface LabelRect {
  /** Mittelpunkt (Ankerposition) in px */
  x: number;
  y: number;
  /** Größe des Labels in px (ohne Rand) */
  w: number;
  h: number;
  /** kleiner = wichtiger */
  priority: number;
  /** nicht sichtbare Labels (Verdeckung, Detailstufe, hinter der Kamera) blockieren nichts */
  visible: boolean;
}

function overlaps(a: LabelRect, b: LabelRect): boolean {
  const m = 4 * LABEL_MARGIN; // verdoppelter Vergleich: 2 · (4 + 4) px, jedes Rechteck +4 px je Seite
  return Math.abs(a.x - b.x) * 2 < a.w + b.w + m && Math.abs(a.y - b.y) * 2 < a.h + b.h + m;
}

/** Gierig nach Priorität: ein Label, das ein bereits platziertes überlappt, wird ausgeblendet. Ergebnis je Eingabe (true = zeigen). */
export function declutter(items: readonly LabelRect[]): boolean[] {
  const show = items.map(() => false);
  const order = items.map((_, i) => i).filter((i) => items[i].visible).sort((a, b) => items[a].priority - items[b].priority || a - b);
  const placed: LabelRect[] = [];
  for (const i of order) {
    if (placed.some((p) => overlaps(p, items[i]))) continue;
    show[i] = true;
    placed.push(items[i]);
  }
  return show;
}

const RANK = { planet: 1, star: 2, dwarf: 3, comet: 4, spacecraft: 5, moon: 6, satellite: 7, asteroid: 8 } as const;

/** Priorität: Fokus > Planeten (Radius absteigend) > Sonne > Zwergplaneten > Kometen > Raumsonden > Monde > Erdsatelliten > Fokus-Asteroid; kleiner = wichtiger */
export function labelPriority(type: BodyType | 'asteroid' | 'spacecraft' | 'satellite', radiusKm: number, focused: boolean): number {
  if (focused) return 0;
  return RANK[type] * 1e7 - radiusKm; // Radien < 1e7 km
}
