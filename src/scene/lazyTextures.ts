import type { BodyData } from '../data/bodies';
import { focusedSystemId } from './moonSystem';

/** Lazy sind nur Mond- und Zwergplanetentexturen (ADR 0004); Planeten, Sonne, Ringe, Himmel laden beim Start */
export function isLazyTexture(body: BodyData): boolean {
  return (body.type === 'moon' || body.type === 'dwarf') && !!body.texture;
}

/**
 * IDs der Körper, deren Textur jetzt zu laden ist: alle lazy Körper des fokussierten Systems, die noch nicht in `loaded` stehen.
 * Merkt sich die zurückgegebenen IDs in `loaded` (zweiter Aufruf ⇒ leer). Ohne System (Übersicht) → leer.
 */
export function lazyTextureIds(system: string | null, bodies: readonly BodyData[], loaded: Set<string>): string[] {
  if (system === null) return [];
  const ids = bodies
    .filter((b) => isLazyTexture(b) && focusedSystemId(b) === system && !loaded.has(b.id))
    .map((b) => b.id);
  for (const id of ids) loaded.add(id);
  return ids;
}
