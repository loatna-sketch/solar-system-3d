/**
 * Adaptive Qualität (ADR 0004, M7.8): reine Zustandsfunktion, nur abwärts.
 * Stufen: 0 = Pixel-Ratio min(dpr, 2), MSAA 4, Bloom · 1 = min(dpr, 1,5) · 2 = 1 · 3 = MSAA 0 · 4 = Bloom aus.
 */
export const MAX_LEVEL = 4;
export const WARMUP_MS = 3000;
export const WINDOW_MS = 2000;
export const PAUSE_MS = 3000;
export const SLOW_MEDIAN_MS = 22;
export const MAX_INTERVAL_MS = 250;

export interface QualityState {
  level: number;
  /** Restliche Einlaufzeit (nur beim Start), ms */
  warmupMs: number;
  /** Restliche Pause nach einem Wechsel, ms */
  pauseMs: number;
  /** Summe der gültigen Intervalle im aktuellen Fenster, ms */
  windowMs: number;
  /** Gültige Intervalle im Fenster und davon langsame (> 22 ms): Median > 22 ⇔ mehr als die Hälfte langsam */
  count: number;
  slow: number;
}

export interface QualitySettings {
  pixelRatio: number;
  samples: number;
  bloom: boolean;
}

export function initialQuality(level = 0): QualityState {
  return { level: Math.min(Math.max(level, 0), MAX_LEVEL), warmupMs: WARMUP_MS, pauseMs: 0, windowMs: 0, count: 0, slow: 0 };
}

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Ein Frame-Intervall (ms) einspeisen; liefert den neuen Zustand (Eingabe bleibt unverändert) */
export function adaptQuality(state: QualityState, dtMs: number): QualityState {
  if (state.level >= MAX_LEVEL) return state;
  // Zeit läuft auch bei verworfenen Intervallen (Hintergrund-Tab) ab
  if (state.warmupMs > 0) return { ...state, warmupMs: Math.max(0, state.warmupMs - dtMs) };
  if (state.pauseMs > 0) return { ...state, pauseMs: Math.max(0, state.pauseMs - dtMs) };
  if (!(dtMs > 0) || dtMs > MAX_INTERVAL_MS) return state;
  const count = state.count + 1;
  const slow = state.slow + (dtMs > SLOW_MEDIAN_MS ? 1 : 0);
  const windowMs = state.windowMs + dtMs;
  if (windowMs < WINDOW_MS) return { ...state, count, slow, windowMs };
  if (slow * 2 > count) return { ...state, level: state.level + 1, pauseMs: PAUSE_MS, windowMs: 0, count: 0, slow: 0 };
  return { ...state, windowMs: 0, count: 0, slow: 0 };
}

export function qualitySettings(level: number, dpr: number): QualitySettings {
  const pixelRatio = level >= 2 ? 1 : Math.min(dpr, level === 1 ? 1.5 : 2);
  return { pixelRatio, samples: level >= 3 ? 0 : 4, bloom: level < 4 };
}

/** `?quality=low` erzwingt die letzte Stufe */
export function forcedLevel(search: string): number | null {
  return new URLSearchParams(search).get('quality') === 'low' ? MAX_LEVEL : null;
}
