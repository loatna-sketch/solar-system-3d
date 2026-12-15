import { bodies } from '../data/bodies';
import type { Clock } from '../sim/clock';
import { advance, createState, heliocentricOf, type NBodyState } from '../sim/nbody';
import { el } from './dom';

/** Körper der Sandbox (Sonne, Planeten, Zwergplaneten mit GM); alles andere (Monde, Gürtel, Sonden) ist dort aus */
export const SANDBOX_IDS: ReadonlySet<string> = new Set(bodies.filter((b) => b.gm !== undefined).map((b) => b.id));

/**
 * Zustand des Sandbox-Modus (ADR 0005, M8.6): reine Logik ohne DOM und Three.js.
 * Eintritt: N-Body-Zustand aus Kepler beim aktuellen jd. Verlassen: Kepler (der Aufrufer zeichnet wieder aus `heliocentricPositions`).
 */
export interface Sandbox {
  readonly active: boolean;
  /** Datum des Eintritts bzw. des letzten Neustarts (Ziel von „Zurücksetzen“) */
  readonly startJd: number;
  readonly state: NBodyState | null;
  enter(jd: number): void;
  exit(): void;
  /** Datumssprung im Zeitpanel: Neustart ab diesem Datum */
  restart(jd: number): void;
  /** „Zurücksetzen“: Neustart ab dem Eintrittsdatum; gibt es zurück (der Aufrufer setzt die Uhr) */
  reset(): number;
  /**
   * `advance` bis `clock.jd` (auch rückwärts) und Uhr auf den erreichten Stand setzen. Rückgabe: true, wenn die Sim
   * wegen des Schrittdeckels (400 × 0,1 d je Frame) nachhinkt – die Zeit wird nie übersprungen.
   */
  step(clock: Clock): boolean;
  /** Position von Körper `id` relativ zur Sandbox-Sonne (AU) */
  position(id: string): [number, number, number];
}

export function createSandbox(): Sandbox {
  let state: NBodyState | null = null;
  let startJd = 0;
  const start = (jd: number) => {
    state = createState(jd);
    startJd = jd;
  };
  return {
    get active() {
      return state !== null;
    },
    get startJd() {
      return startJd;
    },
    get state() {
      return state;
    },
    enter: start,
    exit() {
      state = null;
    },
    restart(jd) {
      if (state) start(jd);
    },
    reset() {
      if (state) start(startJd);
      return startJd;
    },
    step(clock) {
      if (!state) return false;
      const target = clock.jd;
      advance(state, target);
      clock.jd = state.jd;
      return state.jd !== target;
    },
    position(id) {
      if (!state) throw new Error('Sandbox nicht aktiv');
      return heliocentricOf(state, id);
    },
  };
}

/** Taste `N` schaltet um, außer mit Modifikator, bei Wiederholung oder in Formularfeldern */
export function isSandboxKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; repeat: boolean }, inFormControl: boolean): boolean {
  if (inFormControl || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return false;
  return e.key === 'n' || e.key === 'N';
}

export interface SandboxControls {
  setActive(active: boolean): void;
  /** Sim hinkt der Uhr nach (Schrittdeckel): Banner sagt es */
  setLagging(lagging: boolean): void;
}

const BANNER = 'Sandbox – fiktive Bahnen';

/** Button „Sandbox“ + „Zurücksetzen“ im Zeitpanel (wie scaleToggle.ts), Taste N und Banner oben mittig */
export function createSandboxControls(
  root: HTMLElement,
  onToggle: () => void,
  onReset: () => void,
  isForm: (target: EventTarget | null) => boolean,
): SandboxControls {
  const toggle = el('button', { type: 'button', textContent: 'Sandbox', title: 'Sandbox-Modus (Taste N)' });
  const reset = el('button', { type: 'button', textContent: 'Zurücksetzen', title: 'Sandbox neu starten ab Eintrittsdatum', hidden: true });
  const row = el('div', { className: 'tc-row' });
  row.append(toggle, reset);
  root.append(row);
  const banner = el('div', { className: 'sandbox-banner', textContent: BANNER, hidden: true });
  document.body.append(banner);

  toggle.addEventListener('click', onToggle);
  reset.addEventListener('click', onReset);
  window.addEventListener('keydown', (e) => {
    if (isSandboxKey(e, isForm(e.target))) onToggle();
  });

  return {
    setActive(active) {
      banner.hidden = reset.hidden = !active;
      toggle.classList.toggle('active', active);
      toggle.setAttribute('aria-pressed', String(active));
      if (!active) banner.textContent = BANNER;
    },
    setLagging(lagging) {
      const text = lagging ? `${BANNER} (Zeit gedrosselt)` : BANNER;
      if (banner.textContent !== text) banner.textContent = text;
    },
  };
}
