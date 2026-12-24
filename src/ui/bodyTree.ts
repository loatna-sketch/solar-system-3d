/** Reine Logik der hierarchischen Körperliste (ADR 0003): sichtbare Einträge und Mond-Navigation. */
import { parseAsteroidId } from '../sim/belt';
import { isShown, type GroupId, type HiddenGroups } from '../visibility';

export interface TreeBody {
  id: string;
  name: string;
  type: 'star' | 'planet' | 'dwarf' | 'comet' | 'moon' | 'spacecraft' | 'satellite';
  /** Nur Satelliten (ADR 0011): Weltraumteleskop oder Raumstation */
  kind?: 'telescope' | 'station';
  /** Nur Monde: id des Elternkörpers */
  parent?: string;
}

export const DWARF_GROUP_ID = 'group:dwarfs';
export const COMET_GROUP_ID = 'group:comets';
export const SPACECRAFT_GROUP_ID = 'group:spacecraft';
export const SATELLITE_GROUP_ID = 'group:satellites';

const GROUP_ROWS: ReadonlyMap<string, GroupId> = new Map([
  [DWARF_GROUP_ID, 'dwarfs'],
  [COMET_GROUP_ID, 'comets'],
  [SPACECRAFT_GROUP_ID, 'crafts'],
  [SATELLITE_GROUP_ID, 'sats'],
]);

/**
 * Ist der Listeneintrag (Körper, Sonde, Asteroiden-Treffer oder Gruppenzeile) in der Szene ausgeblendet (ADR 0010)?
 * `reveal` enthält Fokus und Fokussystem: diese Einträge sind nie ausgeblendet.
 */
export function isEntryHidden(id: string, bodies: readonly TreeBody[], hidden: HiddenGroups, reveal: ReadonlySet<string>): boolean {
  if (reveal.has(id)) return false;
  const group = GROUP_ROWS.get(id);
  if (group) return hidden.has(group);
  if (parseAsteroidId(id) !== null) return hidden.has('belt');
  const body = bodies.find((b) => b.id === id);
  if (!body) return false;
  const { type, parent } = body;
  if (type === 'spacecraft') return hidden.has('crafts');
  if (type === 'satellite') return hidden.has('sats');
  const p = bodies.find((b) => b.id === parent);
  return !isShown({ id, type, parent }, hidden, reveal, p && p.type !== 'spacecraft' && p.type !== 'satellite' ? { id: p.id, type: p.type, parent: p.parent } : undefined);
}

export type TreeEntry =
  | { kind: 'body'; id: string; name: string; type: TreeBody['type']; depth: 0 | 1 }
  | { kind: 'group'; id: string; name: string; expanded: boolean };

/**
 * Sichtbare Listeneinträge in Anzeigereihenfolge: Sonne, Planeten, Gruppe „Zwergplaneten“ (+ Zwergplaneten, wenn offen).
 * Die Monde des fokussierten Systems (`focusedSystem`, siehe `focusedSystemId`) stehen eingerückt unter ihrem Elternkörper.
 * Die Gruppe ist offen, wenn `dwarfsOpen` gesetzt ist oder das fokussierte System ein Zwergplanet ist (sonst wäre der Fokus unsichtbar).
 * Danach die Gruppe „Kometen“ (M10.4, nur wenn es welche gibt), offen bei `cometsOpen` oder wenn das fokussierte System ein Komet ist.
 * Danach folgt die Gruppe „Raumsonden“ (M8.3, nur wenn es welche gibt), offen bei `craftsOpen` oder wenn `focusedMarker` eine Sonde ist.
 * Zuletzt die Gruppe „Satelliten“ (M14.3, ADR 0011), offen bei `satsOpen` oder wenn `focusedMarker` ein Satellit ist.
 */
export function visibleEntries(
  bodies: TreeBody[],
  focusedSystem: string | null,
  dwarfsOpen: boolean,
  craftsOpen = false,
  focusedMarker: string | null = null,
  cometsOpen = false,
  satsOpen = false,
): TreeEntry[] {
  const entries: TreeEntry[] = [];
  const pushBody = (b: TreeBody) => {
    entries.push({ kind: 'body', id: b.id, name: b.name, type: b.type, depth: 0 });
    if (b.id === focusedSystem) {
      for (const m of bodies) {
        if (m.parent === b.id) entries.push({ kind: 'body', id: m.id, name: m.name, type: m.type, depth: 1 });
      }
    }
  };

  bodies.filter((b) => b.type === 'star').forEach(pushBody);
  bodies.filter((b) => b.type === 'planet').forEach(pushBody);

  const dwarfs = bodies.filter((b) => b.type === 'dwarf');
  if (dwarfs.length > 0) {
    const expanded = dwarfsOpen || dwarfs.some((d) => d.id === focusedSystem);
    entries.push({ kind: 'group', id: DWARF_GROUP_ID, name: 'Zwergplaneten', expanded });
    if (expanded) dwarfs.forEach(pushBody);
  }

  const comets = bodies.filter((b) => b.type === 'comet');
  if (comets.length > 0) {
    const expanded = cometsOpen || comets.some((c) => c.id === focusedSystem);
    entries.push({ kind: 'group', id: COMET_GROUP_ID, name: 'Kometen', expanded });
    if (expanded) comets.forEach(pushBody);
  }

  const crafts = bodies.filter((b) => b.type === 'spacecraft');
  if (crafts.length > 0) {
    const expanded = craftsOpen || crafts.some((c) => c.id === focusedMarker);
    entries.push({ kind: 'group', id: SPACECRAFT_GROUP_ID, name: 'Raumsonden', expanded });
    if (expanded) crafts.forEach(pushBody);
  }

  const sats = bodies.filter((b) => b.type === 'satellite');
  if (sats.length > 0) {
    const expanded = satsOpen || sats.some((s) => s.id === focusedMarker);
    entries.push({ kind: 'group', id: SATELLITE_GROUP_ID, name: 'Satelliten', expanded });
    if (expanded) sats.forEach(pushBody);
  }
  return entries;
}

/**
 * Nächster (dir = 1) bzw. vorheriger (dir = -1) Mond des fokussierten Systems, zyklisch.
 * `currentId` = aktuell fokussierter Körper; ist es der Elternkörper selbst, beginnt die Folge beim ersten (bzw. letzten) Mond.
 * Ohne fokussiertes System oder ohne Monde: null.
 */
export function stepMoon(bodies: TreeBody[], focusedSystem: string | null, currentId: string | null, dir: 1 | -1): string | null {
  if (!focusedSystem) return null;
  const moons = bodies.filter((b) => b.parent === focusedSystem);
  if (moons.length === 0) return null;
  const i = moons.findIndex((m) => m.id === currentId);
  if (i < 0) return (dir === 1 ? moons[0] : moons[moons.length - 1]).id;
  return moons[(i + dir + moons.length) % moons.length].id;
}

export type KeyCommand =
  | { type: 'overview' }
  | { type: 'sun' }
  | { type: 'planet'; index: number }
  | { type: 'moon'; dir: 1 | -1 };

/** Tastenkürzel der Liste; null bei Modifikatoren oder wenn ein Bedienelement den Fokus hat (`inFormControl`). */
export function keyCommand(
  e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean },
  inFormControl: boolean,
): KeyCommand | null {
  if (inFormControl || e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key === 'Escape' || e.key === '0') return { type: 'overview' };
  if (e.key === 's' || e.key === 'S') return { type: 'sun' };
  if (/^[1-9]$/.test(e.key)) return { type: 'planet', index: Number(e.key) - 1 };
  if (e.key === ',') return { type: 'moon', dir: -1 };
  if (e.key === '.') return { type: 'moon', dir: 1 };
  return null;
}
