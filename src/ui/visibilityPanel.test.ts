import { describe, expect, it } from 'vitest';
import { groupRows, headerText, panelKey } from './visibilityPanel';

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

describe('panelKey', () => {
  const k = (key: string, mods: Partial<{ shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean; repeat: boolean }> = {}) => ({
    key,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    ...mods,
  });
  it('H = Ruhig, Shift+H = Alle einblenden, Home = Übersicht', () => {
    expect(panelKey(k('h'), false, false)).toBe('calm');
    expect(panelKey(k('H'), false, false)).toBe('calm'); // Feststelltaste
    expect(panelKey(k('H', { shiftKey: true }), false, false)).toBe('showAll');
    expect(panelKey(k('Home'), false, false)).toBe('home');
    expect(panelKey(k('n'), false, false)).toBeNull();
  });
  it('nie mit Strg, Meta, Alt oder bei Wiederholung; Shift+Home bleibt dem Browser', () => {
    for (const mods of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }]) {
      expect(panelKey(k('h', mods), false, false)).toBeNull();
      expect(panelKey(k('Home', mods), false, false)).toBeNull();
    }
    expect(panelKey(k('Home', { shiftKey: true }), false, false)).toBeNull();
  });
  it('H nicht auf fremden Bedienelementen, Home nur nicht in Eingabefeldern', () => {
    expect(panelKey(k('h'), true, false)).toBeNull();
    expect(panelKey(k('H', { shiftKey: true }), true, false)).toBeNull();
    expect(panelKey(k('Home'), true, false)).toBe('home'); // Fokus auf einem Listen-Button
    expect(panelKey(k('Home'), true, true)).toBeNull(); // Suchfeld, Datum, Auswahl
  });
});
