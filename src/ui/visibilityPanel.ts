/** Abschnitt „Anzeige“ im Körper-Panel (ADR 0010): eine Checkbox je Objektgruppe, „Ruhig“ (Taste `H`) */
import { availableGroups, hiddenCount, isCalm, toggleCalm, toggleGroup, type GroupId, type HiddenGroups } from '../visibility';
import { el, isFormControl } from './dom';

export const GROUP_LABELS: Record<GroupId, string> = {
  moons: 'Monde',
  dwarfs: 'Zwergplaneten',
  belt: 'Asteroidengürtel',
  comets: 'Kometen',
  crafts: 'Raumsonden',
  orbits: 'Bahnlinien',
  labels: 'Labels',
  hz: 'Habitable Zone',
  ghosts: 'Vergleichsbahnen',
};

/** Kopfzeile; die Anzahl macht den Zustand auch zugeklappt sichtbar */
export function headerText(open: boolean, hiddenGroups: number): string {
  return `${open ? '▾' : '▸'} Anzeige${hiddenGroups > 0 ? ` · ${hiddenGroups} aus` : ''}`;
}

export interface GroupRow {
  id: GroupId;
  label: string;
  /** angehakt = sichtbar */
  checked: boolean;
  disabled: boolean;
}

/** Zeilen je Systemart; in der Sandbox bleiben unpassende Gruppen stehen, aber gesperrt */
export function groupRows(hidden: HiddenGroups, exo: boolean, sandbox: boolean): GroupRow[] {
  const available = availableGroups(exo, sandbox);
  return availableGroups(exo, false).map((id) => ({ id, label: GROUP_LABELS[id], checked: !hidden.has(id), disabled: !available.includes(id) }));
}

/** Taste `H` = „Ruhig“, außer mit Modifikator, bei Wiederholung oder in Formularfeldern */
export function isCalmKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; repeat: boolean }, inFormControl: boolean): boolean {
  if (inFormControl || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return false;
  return e.key === 'h' || e.key === 'H';
}

export interface VisibilityPanel {
  /** Zustand oder Sandbox haben sich geändert */
  update(): void;
}

/** Hängt den Abschnitt vor `list` ein (also zwischen Suche und Liste); beim Start zu */
export function createVisibilityPanel(
  list: HTMLElement,
  exo: boolean,
  state: () => { hidden: HiddenGroups; sandbox: boolean },
  onChange: (hidden: HiddenGroups) => void,
): VisibilityPanel {
  let open = false;
  const head = el('button', { type: 'button', className: 'vis-head', title: 'Anzeige ein-/ausklappen' });
  const body = el('div', { id: 'visibility-body', className: 'vis-body', hidden: true });
  head.setAttribute('aria-controls', body.id);
  body.setAttribute('role', 'group');
  body.setAttribute('aria-label', 'Anzeige');
  const section = el('div', { id: 'visibility-panel' });
  section.append(head, body);

  const boxes = new Map<GroupId, HTMLInputElement>();
  for (const { id, label } of groupRows(new Set(), exo, false)) {
    const box = el('input', { type: 'checkbox' });
    box.addEventListener('change', () => {
      const { hidden, sandbox } = state();
      onChange(toggleGroup(hidden, id, availableGroups(exo, sandbox)));
    });
    const row = el('label');
    row.append(box, label);
    body.append(row);
    boxes.set(id, box);
  }
  const calm = el('button', { type: 'button', className: 'vis-calm', textContent: 'Ruhig', title: 'Nur das Wesentliche (Taste H)' });
  body.append(calm);

  const toggleCalmState = () => {
    const { hidden, sandbox } = state();
    onChange(toggleCalm(hidden, availableGroups(exo, sandbox)));
  };
  const update = () => {
    const { hidden, sandbox } = state();
    const available = availableGroups(exo, sandbox);
    head.textContent = headerText(open, hiddenCount(hidden, available));
    head.setAttribute('aria-expanded', String(open));
    body.hidden = !open;
    for (const row of groupRows(hidden, exo, sandbox)) {
      const box = boxes.get(row.id)!;
      box.checked = row.checked;
      box.disabled = row.disabled;
    }
    calm.setAttribute('aria-pressed', String(isCalm(hidden, available)));
  };

  head.addEventListener('click', () => {
    open = !open;
    update();
  });
  calm.addEventListener('click', toggleCalmState);
  window.addEventListener('keydown', (e) => {
    // Nach einem Klick hat ein Bedienelement des Abschnitts den Fokus: dort gilt `H` weiter
    const inForm = isFormControl(e.target) && !section.contains(e.target as Node);
    if (isCalmKey(e, inForm)) toggleCalmState();
  });
  list.before(section);
  update();
  return { update };
}
