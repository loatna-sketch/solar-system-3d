/** Ausblendbare Objektgruppen (ADR 0010). Rein: kein DOM, kein Three.js. Der Zustand ist die Menge der **ausgeblendeten** Gruppen; leer = alles an */
import type { BodyData } from './data/bodies';

/** Feste Reihenfolge; der Name ist zugleich der Wert im Link (`hide=`) */
export const GROUP_IDS = ['moons', 'dwarfs', 'belt', 'comets', 'crafts', 'sats', 'orbits', 'labels', 'hz', 'ghosts'] as const;

export type GroupId = (typeof GROUP_IDS)[number];

export type HiddenGroups = ReadonlySet<GroupId>;

const SOLAR: readonly GroupId[] = ['moons', 'dwarfs', 'belt', 'comets', 'crafts', 'sats', 'orbits', 'labels'];
const SANDBOX: readonly GroupId[] = ['dwarfs', 'orbits', 'labels'];
const EXO: readonly GroupId[] = ['orbits', 'labels', 'hz', 'ghosts'];
/** „Ruhig“, soweit verfügbar */
const CALM: readonly GroupId[] = ['dwarfs', 'belt', 'comets', 'crafts', 'sats', 'ghosts'];

/** Verfügbare Schalter; Exosysteme kennen keine Sandbox */
export function availableGroups(exo: boolean, sandbox: boolean): readonly GroupId[] {
  if (exo) return EXO;
  return sandbox ? SANDBOX : SOLAR;
}

export function toggleGroup(hidden: HiddenGroups, group: GroupId, available: readonly GroupId[]): HiddenGroups {
  const next = new Set(hidden);
  if (available.includes(group) && !next.delete(group)) next.add(group);
  return next;
}

/** Die verfügbaren ausgeblendeten Gruppen sind genau die „Ruhig“-Menge */
export function isCalm(hidden: HiddenGroups, available: readonly GroupId[]): boolean {
  return available.every((g) => hidden.has(g) === CALM.includes(g));
}

/** Ruhig → alle verfügbaren zeigen, sonst genau die „Ruhig“-Menge; nicht verfügbare Gruppen bleiben unverändert */
export function toggleCalm(hidden: HiddenGroups, available: readonly GroupId[]): HiddenGroups {
  const calm = !isCalm(hidden, available);
  const next = new Set(hidden);
  for (const g of available) {
    if (calm && CALM.includes(g)) next.add(g);
    else next.delete(g);
  }
  return next;
}

/** „Alle einblenden“ (M13.6): auch gerade nicht verfügbare Gruppen, damit nach Sandbox- oder Systemwechsel nichts fehlt */
export function showAll(): HiddenGroups {
  return new Set();
}

export function hiddenCount(hidden: HiddenGroups, available: readonly GroupId[]): number {
  return available.filter((g) => hidden.has(g)).length;
}

type GroupedBody = Pick<BodyData, 'id' | 'type' | 'parent'>;

/**
 * Sichtbarkeit eines Körpers. `reveal` (Fokus, Fokussystem, Ereignis-Zusatz) hebt die Gruppen auf.
 * `parent` ist der Elternkörper eines Mondes: Monde von Zwergplaneten gehören auch zu `dwarfs` (sonst schwebte Charon ohne Pluto).
 */
export function isShown(body: GroupedBody, hidden: HiddenGroups, reveal: ReadonlySet<string>, parent: GroupedBody | undefined): boolean {
  if (reveal.has(body.id)) return true;
  if (body.parent !== undefined && hidden.has('moons')) return false;
  if ((body.type === 'dwarf' || parent?.type === 'dwarf') && hidden.has('dwarfs')) return false;
  return !(body.type === 'comet' && hidden.has('comets'));
}

/** `hide=`-Wert → Zustand; Unbekanntes wird einzeln ignoriert, Duplikate entfallen */
export function parseHide(value: string | null): HiddenGroups {
  const names = new Set(value?.split(','));
  return new Set(GROUP_IDS.filter((g) => names.has(g)));
}

/** Umkehrung von `parseHide`, in fester Reihenfolge; `''` = nichts ausgeblendet */
export function formatHide(hidden: HiddenGroups): string {
  return GROUP_IDS.filter((g) => hidden.has(g)).join(',');
}
