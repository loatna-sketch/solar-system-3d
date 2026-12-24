import { describe, expect, it } from 'vitest';
import { declutter, labelPriority, LABEL_MARGIN, type LabelRect } from './labelLayout';

const r = (x: number, y: number, priority: number, visible = true, w = 40, h = 20): LabelRect => ({ x, y, w, h, priority, visible });

describe('declutter', () => {
  it('Planet schlägt Sonne', () => {
    const sun = r(100, 100, labelPriority('star', 695700, false));
    const earth = r(105, 100, labelPriority('planet', 6371, false));
    expect(declutter([sun, earth])).toEqual([false, true]);
  });
  it('größerer Planet schlägt kleineren', () => {
    const merkur = r(100, 100, labelPriority('planet', 2440, false));
    const jupiter = r(100, 100, labelPriority('planet', 69911, false));
    expect(declutter([merkur, jupiter])).toEqual([false, true]);
  });
  it('Fokus gewinnt gegen alles', () => {
    const jupiter = r(100, 100, labelPriority('planet', 69911, false));
    const io = r(100, 100, labelPriority('moon', 1821, true));
    expect(declutter([jupiter, io])).toEqual([false, true]);
  });
  it('Reihenfolge Planet > Sonne > Zwerg > Komet > Raumsonde > Mond > Satellit > Asteroid', () => {
    const p = (t: Parameters<typeof labelPriority>[0]) => labelPriority(t, 1000, false);
    expect(p('planet')).toBeLessThan(p('star'));
    expect(p('star')).toBeLessThan(p('dwarf'));
    expect(p('dwarf')).toBeLessThan(p('comet'));
    expect(p('comet')).toBeLessThan(p('spacecraft'));
    expect(p('spacecraft')).toBeLessThan(p('moon'));
    expect(p('moon')).toBeLessThan(p('satellite'));
    expect(p('satellite')).toBeLessThan(p('asteroid'));
  });
  it('Ergebnis ohne Überlappung inkl. 4 px Rand', () => {
    // 40 breit, je Rechteck +4 px je Seite → Mittelpunktabstand ≥ 40 + 8 = 48
    expect(declutter([r(0, 0, 1), r(47, 0, 2)])).toEqual([true, false]);
    expect(declutter([r(0, 0, 1), r(48, 0, 2)])).toEqual([true, true]);
    expect(declutter([r(0, 0, 1), r(0, 27, 2)])).toEqual([true, false]); // 20 + 8 = 28
    expect(declutter([r(0, 0, 1), r(0, 28, 2)])).toEqual([true, true]);
    expect(LABEL_MARGIN).toBe(4);
  });
  it('nicht überlappende bleiben alle sichtbar', () => {
    expect(declutter([r(0, 0, 3), r(100, 0, 1), r(0, 100, 2), r(100, 100, 4)])).toEqual([true, true, true, true]);
  });
  it('verborgene Eingaben blockieren nichts und bleiben verborgen', () => {
    expect(declutter([r(0, 0, 1, false), r(5, 0, 2)])).toEqual([false, true]);
  });
  it('ausgeblendetes Label blockiert kein weiteres (gierig, nur Platzierte zählen)', () => {
    // b überlappt a (ausgeblendet), c überlappt nur b → c bleibt sichtbar
    expect(declutter([r(0, 0, 1), r(30, 0, 2), r(70, 0, 3)])).toEqual([true, false, true]);
  });
  it('gleiche Priorität: Eingabereihenfolge entscheidet', () => {
    expect(declutter([r(0, 0, 1), r(0, 0, 1)])).toEqual([true, false]);
  });
});
