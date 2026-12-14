import { describe, expect, it } from 'vitest';
import { MAX_LEVEL, adaptQuality, forcedLevel, initialQuality, median, qualitySettings, type QualityState } from './quality';

/** Speist `ms` Millisekunden in Intervallen von `dt` ein */
function feed(state: QualityState, ms: number, dt: number): QualityState {
  let s = state;
  for (let t = 0; t < ms; t += dt) s = adaptQuality(s, dt);
  return s;
}

describe('adaptQuality', () => {
  it('bleibt bei 16 ms auf Stufe 0', () => {
    expect(feed(initialQuality(), 30_000, 16).level).toBe(0);
  });

  it('steigt bei 30 ms nach Einlauf und einem 2-s-Fenster', () => {
    let s = feed(initialQuality(), 3000, 30); // Einlauf
    expect(s.level).toBe(0);
    s = feed(s, 1900, 30);
    expect(s.level).toBe(0); // Fenster noch nicht voll
    s = feed(s, 200, 30);
    expect(s.level).toBe(1);
  });

  it('ignoriert die ersten 3 s', () => {
    expect(feed(initialQuality(), 2990, 30).level).toBe(0);
    expect(feed(initialQuality(), 3000 + 1000, 30).level).toBe(0);
  });

  it('verwirft Intervalle > 250 ms', () => {
    let s = feed(initialQuality(), 3000, 16);
    for (let i = 0; i < 20; i++) s = adaptQuality(s, 400);
    expect(s.level).toBe(0);
    expect(s.samples).toHaveLength(0);
    // 251 verworfen, 250 zählt
    expect(adaptQuality(s, 251).samples).toHaveLength(0);
    expect(adaptQuality(s, 250).samples).toHaveLength(1);
  });

  it('wartet 3 s nach einem Wechsel, dann neues Fenster', () => {
    let s = feed(initialQuality(), 3000 + 2000, 30);
    expect(s.level).toBe(1);
    s = feed(s, 2990, 30);
    expect(s.level).toBe(1);
    s = feed(s, 100, 30); // Pause vorbei, Fenster beginnt
    s = feed(s, 2000, 30);
    expect(s.level).toBe(2);
  });

  it('entscheidet über den Median, nicht den Mittelwert', () => {
    let s = feed(initialQuality(), 3000, 16);
    // 60 % langsame Ausreißer wären Mittelwert > 22, Median bleibt 16
    for (let i = 0; i < 100; i++) s = adaptQuality(s, i % 10 < 3 ? 100 : 16);
    expect(s.level).toBe(0);
  });

  it('bleibt auf Stufe 4 und geht nie zurück', () => {
    let s = initialQuality();
    s = feed(s, 60_000, 40);
    expect(s.level).toBe(MAX_LEVEL);
    s = feed(s, 20_000, 8);
    expect(s.level).toBe(MAX_LEVEL);
    expect(feed(initialQuality(), 60_000, 8).level).toBe(0);
  });

  it('verändert den Eingabezustand nicht', () => {
    const s = initialQuality();
    adaptQuality(s, 16);
    expect(s).toEqual(initialQuality());
  });
});

describe('median / qualitySettings / forcedLevel', () => {
  it('median', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  it('Stufen', () => {
    expect(qualitySettings(0, 3)).toEqual({ pixelRatio: 2, samples: 4, bloom: true });
    expect(qualitySettings(1, 3)).toEqual({ pixelRatio: 1.5, samples: 4, bloom: true });
    expect(qualitySettings(1, 1)).toEqual({ pixelRatio: 1, samples: 4, bloom: true });
    expect(qualitySettings(2, 3)).toEqual({ pixelRatio: 1, samples: 4, bloom: true });
    expect(qualitySettings(3, 3)).toEqual({ pixelRatio: 1, samples: 0, bloom: true });
    expect(qualitySettings(4, 3)).toEqual({ pixelRatio: 1, samples: 0, bloom: false });
  });

  it('?quality=low', () => {
    expect(forcedLevel('?quality=low')).toBe(MAX_LEVEL);
    expect(forcedLevel('?quality=high')).toBeNull();
    expect(forcedLevel('')).toBeNull();
  });
});
