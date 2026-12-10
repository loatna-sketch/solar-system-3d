import { describe, expect, it } from 'vitest';
import { bodies } from '../data/bodies';
import { DWARF_GROUP_ID, keyCommand, stepMoon, visibleEntries } from './bodyTree';
import { focusedSystemId } from '../scene/moonSystem';

const ids = (focus: string | null, open = false) => visibleEntries(bodies, focus, open).map((e) => e.id);

describe('visibleEntries', () => {
  it('ohne Fokus: Sonne, 8 Planeten, eingeklappte Gruppe, keine Monde', () => {
    const e = visibleEntries(bodies, null, false);
    expect(e).toHaveLength(1 + 8 + 1);
    expect(e[e.length - 1]).toMatchObject({ kind: 'group', id: DWARF_GROUP_ID, expanded: false });
    expect(e.some((x) => x.kind === 'body' && x.type === 'moon')).toBe(false);
  });

  it('Fokus Jupiter: seine 6 Monde direkt unter ihm, eingerückt', () => {
    const e = visibleEntries(bodies, 'jupiter', false);
    const i = e.findIndex((x) => x.id === 'jupiter');
    const moons = bodies.filter((b) => b.parent === 'jupiter').map((b) => b.id);
    expect(moons).toHaveLength(6);
    expect(e.slice(i + 1, i + 1 + moons.length).map((x) => x.id)).toEqual(moons);
    expect(e.slice(i + 1, i + 1 + moons.length).every((x) => x.kind === 'body' && x.depth === 1)).toBe(true);
    expect(e).toHaveLength(1 + 8 + 6 + 1);
  });

  it('Mond fokussiert: System bleibt über focusedSystemId offen', () => {
    const sys = focusedSystemId(bodies.find((b) => b.id === 'titan'));
    expect(sys).toBe('saturn');
    expect(ids(sys)).toContain('titan');
    expect(ids(sys)).not.toContain('io');
  });

  it('Gruppe aufgeklappt: 5 Zwergplaneten', () => {
    const e = visibleEntries(bodies, null, true);
    expect(e).toHaveLength(1 + 8 + 1 + 5);
    expect(e.find((x) => x.kind === 'group')).toMatchObject({ expanded: true });
  });

  it('fokussierter Zwergplanet öffnet die Gruppe und zeigt seine Monde', () => {
    const e = ids('pluto');
    expect(e.slice(e.indexOf('pluto') + 1, e.indexOf('pluto') + 4)).toEqual(['charon', 'nix', 'hydra']);
    expect(visibleEntries(bodies, 'pluto', false).find((x) => x.kind === 'group')).toMatchObject({ expanded: true });
  });

  it('Erde (1 Mond) und Merkur (keine)', () => {
    expect(ids('earth')).toContain('moon');
    expect(visibleEntries(bodies, 'mercury', false)).toHaveLength(10);
  });
});

describe('stepMoon', () => {
  it('Elternkörper: . = erster, , = letzter Mond', () => {
    expect(stepMoon(bodies, 'saturn', 'saturn', 1)).toBe('mimas');
    expect(stepMoon(bodies, 'saturn', 'saturn', -1)).toBe('phoebe');
  });

  it('zyklisch in beide Richtungen', () => {
    expect(stepMoon(bodies, 'saturn', 'mimas', 1)).toBe('enceladus');
    expect(stepMoon(bodies, 'saturn', 'phoebe', 1)).toBe('mimas');
    expect(stepMoon(bodies, 'saturn', 'mimas', -1)).toBe('phoebe');
  });

  it('Einzelmond bleibt bei sich', () => {
    expect(stepMoon(bodies, 'earth', 'moon', 1)).toBe('moon');
    expect(stepMoon(bodies, 'earth', 'moon', -1)).toBe('moon');
  });

  it('ohne System oder ohne Monde: null', () => {
    expect(stepMoon(bodies, null, null, 1)).toBeNull();
    expect(stepMoon(bodies, 'mercury', 'mercury', 1)).toBeNull();
    expect(stepMoon(bodies, 'ceres', 'ceres', 1)).toBeNull();
  });
});

describe('keyCommand', () => {
  const k = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {}) => ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    ...mods,
  });

  it('Zuordnung', () => {
    expect(keyCommand(k('.'), false)).toEqual({ type: 'moon', dir: 1 });
    expect(keyCommand(k(','), false)).toEqual({ type: 'moon', dir: -1 });
    expect(keyCommand(k('3'), false)).toEqual({ type: 'planet', index: 2 });
    expect(keyCommand(k('S'), false)).toEqual({ type: 'sun' });
    expect(keyCommand(k('Escape'), false)).toEqual({ type: 'overview' });
    expect(keyCommand(k('x'), false)).toBeNull();
  });

  it('ignoriert Formularfelder und Modifikatoren', () => {
    expect(keyCommand(k('.'), true)).toBeNull();
    expect(keyCommand(k(','), true)).toBeNull();
    expect(keyCommand(k('.', { ctrlKey: true }), false)).toBeNull();
    expect(keyCommand(k('1', { metaKey: true }), false)).toBeNull();
  });
});
