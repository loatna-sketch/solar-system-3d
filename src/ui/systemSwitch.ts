import type { ExoSystem } from '../data/exoplanets';
import { galaxyPageHref } from '../galaxy/galaxyUrl';
import { el } from './dom';

/** Gewähltes Exosystem aus `?system=<id>`; fehlt oder unbekannt = `null` (Sonnensystem) */
export function systemFromSearch(search: string, systems: readonly ExoSystem[]): ExoSystem | null {
  const id = new URLSearchParams(search).get('system');
  return systems.find((s) => s.id === id) ?? null;
}

/** Link auf dasselbe Dokument mit `system=<id>` (`null` = Sonnensystem: Parameter entfällt); übrige Parameter (z. B. `quality`) bleiben */
export function systemHref(pathname: string, search: string, id: string | null): string {
  const params = new URLSearchParams(search);
  if (id) params.set('system', id);
  else params.delete('system');
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

const SOLAR_LABEL = 'Sonnensystem';

/** Auswahlfeld oben im Körper-Panel; ein Wechsel lädt die Seite neu (ADR 0006) */
export function createSystemSwitch(
  panel: HTMLElement,
  current: ExoSystem | null,
  systems: readonly ExoSystem[],
  navigate: (href: string) => void = (href) => window.location.assign(href),
): HTMLSelectElement {
  const select = el('select', { id: 'system-switch', title: 'System wählen' });
  select.setAttribute('aria-label', 'System wählen');
  select.add(new Option(SOLAR_LABEL, '', false, current === null));
  for (const s of systems) select.add(new Option(s.name, s.id, false, s.id === current?.id));
  select.addEventListener('change', () => navigate(systemHref(window.location.pathname, window.location.search, select.value || null)));
  const map = el('a', { id: 'galaxy-link', href: galaxyPageHref(window.location.search, current?.id ?? 'sun'), textContent: 'Galaxiekarte', title: 'Lage der Systeme in der Milchstraße' });
  const row = el('div', { id: 'system-row' });
  row.append(select, map);
  panel.prepend(row);
  return select;
}
