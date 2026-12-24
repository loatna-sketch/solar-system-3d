import { describe, expect, it } from 'vitest';
import { bodies, comets, cometToBody } from './data/bodies';
import { GROUP_IDS, availableGroups, formatHide, hiddenCount, isCalm, isShown, parseHide, showAll, toggleCalm, toggleGroup, type GroupId, type HiddenGroups } from './visibility';

const solar = availableGroups(false, false);
const sandbox = availableGroups(false, true);
const exo = availableGroups(true, false);
const set = (...g: GroupId[]): HiddenGroups => new Set(g);
const CALM_SOLAR = set('dwarfs', 'belt', 'comets', 'crafts', 'sats');

const all = [...bodies, ...comets.map(cometToBody)];
const body = (id: string) => all.find((b) => b.id === id)!;
/** `reveal` wie in ADR 0010: Fokus-ID + Fokussystem */
const shown = (id: string, hidden: HiddenGroups, ...reveal: string[]) => {
  const b = body(id);
  return isShown(b, hidden, new Set(reveal), b.parent ? body(b.parent) : undefined);
};

describe('visibility', () => {
  it('verfügbare Gruppen je System und Sandbox', () => {
    expect(solar).toEqual(['moons', 'dwarfs', 'belt', 'comets', 'crafts', 'sats', 'orbits', 'labels']);
    expect(sandbox).toEqual(['dwarfs', 'orbits', 'labels']);
    expect(exo).toEqual(['orbits', 'labels', 'hz', 'ghosts']);
  });

  it('showAll leert auch nicht verfügbare Gruppen, `hide` entfällt', () => {
    expect(showAll().size).toBe(0);
    expect(formatHide(showAll())).toBe('');
  });

  it('toggleGroup schaltet nur verfügbare Gruppen', () => {
    expect(toggleGroup(set(), 'belt', solar)).toEqual(set('belt'));
    expect(toggleGroup(set('belt'), 'belt', solar)).toEqual(set());
    expect(toggleGroup(set('belt'), 'belt', sandbox)).toEqual(set('belt'));
    expect(toggleGroup(set(), 'hz', solar)).toEqual(set());
  });

  it('„Ruhig“ aus leerem, ruhigem und gemischtem Zustand', () => {
    expect(toggleCalm(set(), solar)).toEqual(CALM_SOLAR);
    expect(isCalm(CALM_SOLAR, solar)).toBe(true);
    expect(toggleCalm(CALM_SOLAR, solar)).toEqual(set());
    const mixed = set('moons', 'belt', 'labels');
    expect(isCalm(mixed, solar)).toBe(false);
    expect(isCalm(set(...CALM_SOLAR, 'labels'), solar)).toBe(false);
    expect(toggleCalm(mixed, solar)).toEqual(CALM_SOLAR);
    expect(toggleCalm(set(), sandbox)).toEqual(set('dwarfs'));
    expect(toggleCalm(set(), exo)).toEqual(set('ghosts'));
  });

  it('nicht verfügbare Gruppen bleiben erhalten und zählen nicht', () => {
    const hidden = set('moons', 'belt', 'hz');
    expect(toggleCalm(hidden, sandbox)).toEqual(set('moons', 'belt', 'hz', 'dwarfs'));
    expect(toggleCalm(set('moons', 'belt', 'dwarfs'), sandbox)).toEqual(set('moons', 'belt'));
    expect(hiddenCount(hidden, solar)).toBe(2);
    expect(hiddenCount(hidden, sandbox)).toBe(0);
    expect(hiddenCount(hidden, exo)).toBe(1);
  });

  it('`sats`: nach `crafts`, Teil von „Ruhig“, nur im Sonnensystem ohne Sandbox, Roundtrip', () => {
    expect(GROUP_IDS.indexOf('sats')).toBe(GROUP_IDS.indexOf('crafts') + 1);
    expect(toggleCalm(set(), solar).has('sats')).toBe(true);
    expect([sandbox, exo].some((g) => g.includes('sats'))).toBe(false);
    expect(parseHide(formatHide(set('sats')))).toEqual(set('sats'));
    expect(formatHide(set('sats'))).toBe('sats');
  });

  it('isShown: Sonne und Planeten immer', () => {
    const hidden = set(...GROUP_IDS);
    for (const b of bodies.filter((x) => x.type === 'star' || x.type === 'planet')) expect(shown(b.id, hidden)).toBe(true);
  });

  it('isShown: Halley nur im Fokus', () => {
    expect(shown('halley', set())).toBe(true);
    expect(shown('halley', set('comets'))).toBe(false);
    expect(shown('halley', set('comets'), 'halley')).toBe(true);
    expect(shown('encke', set('comets'), 'halley')).toBe(false);
  });

  it('isShown: Monde folgen `moons` und ihrem Elternkörper', () => {
    expect(shown('io', set('moons'))).toBe(false);
    expect(shown('moon', set('moons'), 'moon')).toBe(true);
    expect(shown('io', set('dwarfs'))).toBe(true);
    expect(shown('charon', set('dwarfs'))).toBe(false);
    expect(shown('pluto', set('dwarfs'))).toBe(false);
    expect(shown('charon', set('dwarfs'), 'pluto')).toBe(false); // Pluto im Fokus erscheint allein
  });

  it('isShown: Charon im Fokus zeigt Pluto, aber nicht die übrigen Plutomonde', () => {
    const hidden = set('moons', 'dwarfs');
    expect(shown('charon', hidden, 'charon', 'pluto')).toBe(true);
    expect(shown('pluto', hidden, 'charon', 'pluto')).toBe(true);
    expect(shown('nix', hidden, 'charon', 'pluto')).toBe(false);
  });

  it('isShown: Pluto während der Begegnung (Fokussystem der Sonde)', () => {
    expect(shown('pluto', set('dwarfs'), 'new-horizons', 'pluto')).toBe(true);
    expect(shown('ceres', set('dwarfs'), 'new-horizons', 'pluto')).toBe(false);
  });

  it('parseHide ignoriert Unbekanntes und Duplikate, formatHide in fester Reihenfolge', () => {
    expect(formatHide(parseHide('labels,xyz,moons,,labels,Belt'))).toBe('moons,labels');
    expect(formatHide(parseHide(null))).toBe('');
    expect(parseHide('')).toEqual(set());
    expect(parseHide(formatHide(set(...GROUP_IDS)))).toEqual(set(...GROUP_IDS));
    expect(formatHide(set('ghosts', 'moons'))).toBe('moons,ghosts');
  });
});
