/** Abschnitt „Anzeige“ im Körper-Panel (ADR 0010): eine Checkbox je Objektgruppe, „Ruhig“ (`H`), „Alle einblenden“ (`Shift+H`) und „Home“ (`Pos1`, setzt alles zurück, `home.ts`) */
import { availableGroups, hiddenCount, isCalm, showAll, toggleCalm, toggleGroup, type GroupId, type HiddenGroups } from '../visibility';
import { el, isFormControl } from './dom';

export const GROUP_LABELS: Record<GroupId, string> = {
  moons: 'Monde',
  dwarfs: 'Zwergplaneten',
  belt: 'Asteroidengürtel',
  comets: 'Kometen',
  crafts: 'Raumsonden',
  sats: 'Satelliten',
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

export type PanelKey = 'calm' | 'showAll' | 'home';

/**
 * `H` = „Ruhig“, `Shift+H` = „Alle einblenden“, `Home` (Pos1) = alles zurücksetzen; nie mit Strg/Meta/Alt oder bei Wiederholung.
 * `inControl`: ein fremdes Bedienelement hat den Fokus (gilt für `H`). `inField`: Eingabefeld, das `Home` selbst braucht –
 * auf Buttons und Auswahllisten wirkt `Home` dagegen, sonst griffe es nach einem Klick in der Liste nicht.
 */
export function panelKey(
  e: { key: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean; repeat: boolean },
  inControl: boolean,
  inField: boolean,
): PanelKey | null {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return null;
  if (e.key === 'Home') return inField || e.shiftKey ? null : 'home';
  if (inControl || (e.key !== 'h' && e.key !== 'H')) return null;
  return e.shiftKey ? 'showAll' : 'calm'; // shiftKey statt Großbuchstabe: Feststelltaste ändert nichts
}

export interface VisibilityPanel {
  /** Zustand oder Sandbox haben sich geändert */
  update(): void;
  /** Abschnitt zuklappen wie beim Start */
  close(): void;
}

/** Hängt den Abschnitt vor `list` ein (also zwischen Suche und Liste); beim Start zu */
export function createVisibilityPanel(
  list: HTMLElement,
  exo: boolean,
  state: () => { hidden: HiddenGroups; sandbox: boolean },
  onChange: (hidden: HiddenGroups) => void,
  onHome: () => void,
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
  const all = el('button', { type: 'button', className: 'vis-all', textContent: 'Alle einblenden', title: 'Alle Gruppen wieder zeigen (Shift+H)' });
  const home = el('button', { type: 'button', className: 'vis-home', textContent: 'Home', title: 'Alles zurück auf den Start: Übersicht, Zeit, Maßstab, Gruppen (Taste Pos1/Home)' });
  const actions = el('div', { className: 'vis-actions' });
  actions.append(calm, all, home);
  body.append(actions);

  const toggleCalmState = () => {
    const { hidden, sandbox } = state();
    onChange(toggleCalm(hidden, availableGroups(exo, sandbox)));
  };
  const showAllGroups = () => onChange(showAll());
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
  all.addEventListener('click', showAllGroups);
  home.addEventListener('click', onHome);
  window.addEventListener('keydown', (e) => {
    // Nach einem Klick hat ein Bedienelement des Abschnitts den Fokus: dort gilt `H` weiter
    const inControl = isFormControl(e.target) && !section.contains(e.target as Node);
    const t = e.target;
    // Auswahllisten nicht: nach einer Tempowahl behält das `<select>` den Fokus, „Home“ soll trotzdem greifen
    const inField = t instanceof HTMLInputElement && t.type !== 'checkbox';
    const action = panelKey(e, inControl, inField);
    if (action === 'calm') toggleCalmState();
    else if (action === 'showAll') showAllGroups();
    else if (action === 'home') {
      e.preventDefault(); // sonst scrollt das Körper-Panel an den Anfang
      onHome();
    }
  });
  list.before(section);
  update();
  return {
    update,
    close() {
      open = false;
      update();
    },
  };
}
