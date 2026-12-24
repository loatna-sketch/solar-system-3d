import { describe, expect, it } from 'vitest';
import { groupRows, headerText, isCalmKey } from './visibilityPanel';

describe('headerText', () => {
  it('ohne und mit Anzahl, zu und offen', () => {
    expect(headerText(false, 0)).toBe('▸ Anzeige');
    expect(headerText(false, 4)).toBe('▸ Anzeige · 4 aus');
    expect(headerText(true, 1)).toBe('▾ Anzeige · 1 aus');
  });
});

describe('groupRows', () => {
  it('Sonnensystem: sieben Zeilen, angehakt = sichtbar, nichts gesperrt', () => {
    const rows = groupRows(new Set(['belt']), false, false);
    expect(rows.map((r) => r.id)).toEqual(['moons', 'dwarfs', 'belt', 'comets', 'crafts', 'orbits', 'labels']);
    expect(rows.filter((r) => !r.checked).map((r) => r.id)).toEqual(['belt']);
    expect(rows.some((r) => r.disabled)).toBe(false);
  });

  it('Sandbox: nur Zwergplaneten, Bahnlinien und Labels sind frei', () => {
    const free = groupRows(new Set(), false, true).filter((r) => !r.disabled);
    expect(free.map((r) => r.id)).toEqual(['dwarfs', 'orbits', 'labels']);
    expect(groupRows(new Set(), false, true)).toHaveLength(7);
  });

  it('Exosystem: nur die vier eigenen Gruppen', () => {
    expect(groupRows(new Set(), true, false).map((r) => r.label)).toEqual(['Bahnlinien', 'Labels', 'Habitable Zone', 'Vergleichsbahnen']);
  });
});

describe('isCalmKey', () => {
  const k = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; repeat: boolean }> = {}) => ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    ...mods,
  });
  it('H und h, sonst nichts', () => {
    expect(isCalmKey(k('h'), false)).toBe(true);
    expect(isCalmKey(k('H'), false)).toBe(true);
    expect(isCalmKey(k('n'), false)).toBe(false);
  });
  it('nicht mit Modifikator, bei Wiederholung oder im Formularfeld', () => {
    for (const mods of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }]) expect(isCalmKey(k('h', mods), false)).toBe(false);
    expect(isCalmKey(k('h'), true)).toBe(false);
  });
});
