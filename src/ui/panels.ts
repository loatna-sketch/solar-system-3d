import { el } from './dom';

/** Breakpoint (px): bis einschließlich dieser Breite gilt das Handy-Layout (CSS `max-width: 600px`, ADR 0004) */
export const PHONE_MAX_WIDTH = 600;

export interface PanelState {
  list: boolean;
  time: boolean;
}

export const isPhoneWidth = (width: number): boolean => width <= PHONE_MAX_WIDTH;

/** Startzustand je Breite: Handy beide zu, sonst beide offen */
export const initialPanels = (phone: boolean): PanelState => ({ list: !phone, time: !phone });

export const togglePanel = (s: PanelState, which: keyof PanelState): PanelState => ({ ...s, [which]: !s[which] });

/** Auswahl eines Körpers schließt die Liste (das Zeitpanel bleibt) */
export const afterSelect = (s: PanelState): PanelState => ({ ...s, list: false });

/** Aufgeklappte Info-Zeilen und Zeitpanel teilen sich am Handy den Platz: Aufklappen schließt das Zeitpanel */
export const afterDetails = (s: PanelState): PanelState => ({ ...s, time: false });

export const closeAll = (): PanelState => ({ list: false, time: false });

/** Breitenwechsel setzt den Startzustand der neuen Breite (Zustand wird nicht gespeichert) */
export const onWidthChange = (phone: boolean): PanelState => initialPanels(phone);

export interface Panels {
  openList(): void;
  afterSelect(): void;
  /** Info-Zeilen wurden aufgeklappt */
  afterDetails(): void;
  /** Startzustand der aktuellen Breite */
  reset(): void;
}

/**
 * Handy-Layout: Buttons `≡` (Liste) und `⏱` (Zeitpanel) schalten die Panels per Klasse `collapsed`.
 * Das CSS wertet `collapsed` und die Buttons nur ≤ 600 px aus; darüber bleibt alles offen.
 */
export function createPanels(listPanel: HTMLElement, timePanel: HTMLElement, onTimeOpen: () => void): Panels {
  const mq = window.matchMedia(`(max-width: ${PHONE_MAX_WIDTH}px)`);
  let state = initialPanels(mq.matches);

  const mk = (id: string, glyph: string, label: string, target: HTMLElement, which: keyof PanelState) => {
    const b = el('button', { type: 'button', id, textContent: glyph, title: label });
    b.className = 'panel-toggle';
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-controls', target.id);
    b.addEventListener('click', () => set(togglePanel(state, which)));
    document.body.append(b);
    return b;
  };
  const listBtn = mk('panel-list-btn', '≡', 'Körperliste', listPanel, 'list');
  const timeBtn = mk('panel-time-btn', '⏱', 'Zeitsteuerung', timePanel, 'time');

  const apply = () => {
    listPanel.classList.toggle('collapsed', !state.list);
    timePanel.classList.toggle('collapsed', !state.time);
    listBtn.setAttribute('aria-expanded', String(state.list));
    timeBtn.setAttribute('aria-expanded', String(state.time));
  };
  const set = (s: PanelState) => {
    if (s.time && !state.time) onTimeOpen();
    state = s;
    apply();
  };

  mq.addEventListener('change', (e) => set(onWidthChange(e.matches)));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') set(closeAll());
  });
  apply();

  return {
    openList: () => set({ ...state, list: true }),
    afterSelect: () => set(afterSelect(state)),
    afterDetails: () => set(afterDetails(state)),
    reset: () => set(initialPanels(mq.matches)),
  };
}
