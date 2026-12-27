/** „Home“ (M13.7): alles Wählbare zurück auf den Zustand des ersten Ladens ohne Link. Rein: kein DOM, kein Three.js */
import type { ScaleTransition } from '../scaleTransition';
import type { Clock } from '../sim/clock';
import type { HiddenGroups } from '../visibility';
import { SPEEDS, parseShareState, type ShareContext, type ShareState } from './shareState';

/** Die Standardwerte des Teilen-Links plus die Uhrzeit: `t: null` = „jetzt“, wie beim ersten Laden */
export type InitialState = ShareState & { jd: number };

export function initialState(ctx: ShareContext, nowJd: number): InitialState {
  return { ...parseShareState('', ctx), jd: nowJd };
}

/** Was `goHome` in der App schaltet; Exosystem (`?system=`) und Qualitätsstufe bleiben außen vor */
export interface HomeView {
  clock: Clock;
  scale: ScaleTransition;
  setSpeed(daysPerSecond: number): void;
  /** Beschriftung des Maßstabsknopfs */
  showScale(real: boolean): void;
  setSandbox(on: boolean): void;
  /** Himmel von der Erde (ADR 0013) */
  setSky(on: boolean): void;
  setHidden(hidden: HiddenGroups): void;
  /** Bahnen und Positionen nach dem Datumssprung */
  onTimeJump(): void;
  /** `null` = Übersicht mit Kameraflug */
  select(id: string | null): void;
  /** Suche, aufgeklappte Gruppen und Abschnitte, Handy-Panels */
  resetUi(): void;
  /** Link-Parameter nachführen (`replaceState`) */
  syncUrl(): void;
}

export function goHome(view: HomeView, state: InitialState): void {
  const { clock } = view;
  view.setSky(state.sky); // zuerst: Ausschalten stellt das Tempo von vor dem Himmel wieder her
  clock.jd = state.jd;
  clock.direction = state.direction;
  clock.paused = state.paused;
  view.setSpeed(SPEEDS.find((s) => s.key === state.speed)!.daysPerSecond);
  view.scale.target = state.real ? 1 : 0; // animiert wie beim Umschalten
  view.showScale(state.real);
  view.setSandbox(state.sandbox); // nach der Uhr: Verlassen rechnet Kepler beim neuen jd
  view.setHidden(state.hide);
  view.onTimeJump();
  view.select(state.focus);
  view.resetUi(); // nach `select`, das Liste und Panels selbst verändert
  view.syncUrl();
}
