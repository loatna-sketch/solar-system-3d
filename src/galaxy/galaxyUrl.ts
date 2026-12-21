/** URL-Zustand der Galaxiekarte (ADR 0008); rein, ohne DOM. Defaults entfallen, `quality` bleibt, ungültige Werte werden einzeln ignoriert. */
export type GalaxyLevel = 'galaxy' | 'near';
export interface GalaxyState {
  level: GalaxyLevel;
  /** nur mit `level = near` und bekannter id (`sun` oder System-id) */
  focus: string | null;
  /** `scale=real`: linearer Maßstab der Sonnenumgebung */
  real: boolean;
}

export const DEFAULT_GALAXY_STATE: GalaxyState = { level: 'galaxy', focus: null, real: false };

export function parseGalaxyState(search: string, ids: readonly string[]): GalaxyState {
  const p = new URLSearchParams(search);
  const level: GalaxyLevel = p.get('level') === 'near' ? 'near' : 'galaxy';
  const focusParam = p.get('focus');
  const focus = level === 'near' && focusParam !== null && (focusParam === 'sun' || ids.includes(focusParam)) ? focusParam : null;
  return { level, focus, real: p.get('scale') === 'real' };
}

/** Query-String (mit `?`, oder leer) für `state`; übrige Parameter aus `search` (z. B. `quality`) bleiben, die Karten-Parameter werden neu gesetzt */
export function galaxySearch(state: GalaxyState, search: string): string {
  const p = new URLSearchParams(search);
  for (const k of ['level', 'focus', 'scale']) p.delete(k);
  if (state.level === 'near') {
    p.set('level', 'near');
    if (state.focus) p.set('focus', state.focus);
  }
  if (state.real) p.set('scale', 'real');
  const q = p.toString();
  return q ? `?${q}` : '';
}

function qualityOnly(search: string): string {
  const q = new URLSearchParams(search).get('quality');
  return q === null ? '' : `?${new URLSearchParams({ quality: q }).toString()}`;
}

/** System → Karte (nur `quality` wird übernommen): mit `focus` (System-id oder `sun`) Stufe Sonnenumgebung, sonst Stufe Galaxie */
export function galaxyPageHref(search: string, focus: string | null = null): string {
  const q = qualityOnly(search);
  return `galaxy.html${focus ? galaxySearch({ level: 'near', focus, real: false }, q) : q}`;
}

/** Karte → System: `index.html?system=<id>` (Sonne = `null` → ohne `system`); nur `quality` wird übernommen */
export function systemPageHref(search: string, id: string | null): string {
  const p = new URLSearchParams(qualityOnly(search));
  if (id) p.set('system', id);
  const q = p.toString();
  return q ? `index.html?${q}` : 'index.html';
}
