import { bodies } from '../data/bodies';
import type { Clock } from '../sim/clock';
import { AU_KM } from '../sim/kepler';
import {
  VISITOR_ID, addVisitor, advance, createState, heliocentricOf, heliocentricVelocityOf, massFactorOf, setMassFactor, stepMassLevel, type NBodyState,
} from '../sim/nbody';
import { el } from './dom';
import { formatFactor } from './format';

/** Körper der Sandbox (Sonne, Planeten, Zwergplaneten mit GM); alles andere (Monde, Gürtel, Sonden) ist dort aus */
export const SANDBOX_IDS: ReadonlySet<string> = new Set(bodies.filter((b) => b.gm !== undefined).map((b) => b.id));

/** Wählbar (Liste, Suche, Fokus)? In der Sandbox nur SANDBOX_IDS – Monde, Asteroiden und Sonden existieren dort nicht */
export function isSelectableIn(sandboxActive: boolean, id: string): boolean {
  return !sandboxActive || SANDBOX_IDS.has(id);
}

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
  /** Geschwindigkeit von Körper `id` relativ zur Sandbox-Sonne (km/s) */
  speedKmS(id: string): number;
  /** Massefaktor von Körper `id` (Start 1) */
  massFactor(id: string): number;
  /** Massefaktor eine Stufe hoch (+1) oder runter (−1); gibt den neuen Faktor zurück. Die Geschwindigkeit bleibt. */
  stepMass(id: string, dir: 1 | -1): number;
  /** Besucherstern vorhanden? */
  readonly hasVisitor: boolean;
  /** Fügt den Besucherstern hinzu; ein vorhandener wird ersetzt (Start wie am Anfang, Spur im Aufrufer leeren) */
  addVisitor(): void;
}

/** Anzeige „Jupiter ×10“ (Faktor mit deutschem Komma) */
export function massLabel(name: string, k: number): string {
  return `${name} ×${formatFactor(k)}`;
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
    get hasVisitor() {
      return state !== null && state.ids.includes(VISITOR_ID);
    },
    addVisitor() {
      if (!state) throw new Error('Sandbox nicht aktiv');
      addVisitor(state);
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
    speedKmS(id) {
      if (!state) throw new Error('Sandbox nicht aktiv');
      const v = heliocentricVelocityOf(state, id);
      return (Math.hypot(v[0], v[1], v[2]) * AU_KM) / 86400;
    },
    massFactor(id) {
      if (!state) throw new Error('Sandbox nicht aktiv');
      return massFactorOf(state, id);
    },
    stepMass(id, dir) {
      if (!state) throw new Error('Sandbox nicht aktiv');
      const k = stepMassLevel(massFactorOf(state, id), dir);
      setMassFactor(state, id, k);
      return k;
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
  /** Masse-Zeile: `label` („Jupiter ×10“) oder `null` ohne Fokus-Körper; `canDec`/`canInc` sperren die Buttons an den Enden */
  setMass(label: string | null, canDec: boolean, canInc: boolean): void;
}

const BANNER = 'Sandbox – fiktive Bahnen';
const NO_FOCUS = 'Masse: Körper wählen';

/** Button „Sandbox“ + „Zurücksetzen“ im Zeitpanel (wie scaleToggle.ts), Taste N und Banner oben mittig */
export function createSandboxControls(
  root: HTMLElement,
  onToggle: () => void,
  onReset: () => void,
  isForm: (target: EventTarget | null) => boolean,
  onMass: (dir: 1 | -1) => void = () => {},
  onVisitor: () => void = () => {},
  /** false (Exosysteme, ADR 0006): keine Bedienelemente, keine Taste N */
  enabled = true,
): SandboxControls {
  if (!enabled) return { setActive() {}, setLagging() {}, setMass() {} };
  const toggle = el('button', { type: 'button', textContent: 'Sandbox', title: 'Sandbox-Modus (Taste N)' });
  const reset = el('button', { type: 'button', textContent: 'Zurücksetzen', title: 'Sandbox neu starten ab Eintrittsdatum', hidden: true });
  const visitor = el('button', { type: 'button', textContent: 'Besucherstern', title: 'Stern (1 M☉) aus 200 AU Entfernung einfliegen lassen; erneuter Klick ersetzt ihn', hidden: true });
  const row = el('div', { className: 'tc-row tc-space-only' });
  row.append(toggle, reset, visitor);
  const dec = el('button', { type: 'button', textContent: '−', title: 'Masse des Fokus-Körpers eine Stufe kleiner' });
  const inc = el('button', { type: 'button', textContent: '+', title: 'Masse des Fokus-Körpers eine Stufe größer' });
  const massLabelEl = el('span', { className: 'tc-mass', textContent: NO_FOCUS });
  const massRow = el('div', { className: 'tc-row tc-space-only', hidden: true });
  massRow.append(dec, massLabelEl, inc);
  root.append(row, massRow);
  dec.disabled = inc.disabled = true;
  dec.addEventListener('click', () => onMass(-1));
  inc.addEventListener('click', () => onMass(1));
  const banner = el('div', { className: 'sandbox-banner', textContent: BANNER, hidden: true });
  document.body.append(banner);

  toggle.addEventListener('click', onToggle);
  reset.addEventListener('click', onReset);
  visitor.addEventListener('click', onVisitor);
  window.addEventListener('keydown', (e) => {
    if (isSandboxKey(e, isForm(e.target))) onToggle();
  });

  return {
    setActive(active) {
      banner.hidden = reset.hidden = visitor.hidden = massRow.hidden = !active;
      toggle.classList.toggle('active', active);
      toggle.setAttribute('aria-pressed', String(active));
      if (!active) banner.textContent = BANNER;
    },
    setMass(label, canDec, canInc) {
      const text = label ?? NO_FOCUS;
      if (massLabelEl.textContent !== text) massLabelEl.textContent = text;
      dec.disabled = label === null || !canDec;
      inc.disabled = label === null || !canInc;
    },
    setLagging(lagging) {
      const text = lagging ? `${BANNER} (Zeit gedrosselt)` : BANNER;
      if (banner.textContent !== text) banner.textContent = text;
    },
  };
}
