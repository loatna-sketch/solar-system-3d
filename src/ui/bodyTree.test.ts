import { describe, expect, it } from 'vitest';
import { bodies } from '../data/bodies';
import { COMET_GROUP_ID, DWARF_GROUP_ID, SATELLITE_GROUP_ID, SPACECRAFT_GROUP_ID, isEntryHidden, keyCommand, stepMoon, visibleEntries } from './bodyTree';
import type { TreeBody } from './bodyTree';
import { focusedSystemId } from '../scene/moonSystem';
import type { GroupId } from '../visibility';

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

describe('Gruppe „Raumsonden“ (M8.3)', () => {
  const crafts: TreeBody[] = [
    { id: 'voyager1', name: 'Voyager 1', type: 'spacecraft' },
    { id: 'voyager2', name: 'Voyager 2', type: 'spacecraft' },
  ];
  const all = [...bodies, ...crafts];
  const entries = (open: boolean, focusedCraft: string | null = null) => visibleEntries(all, null, false, open, focusedCraft);

  it('eingeklappt: nur die Gruppe, nach der Zwergplaneten-Gruppe', () => {
    const e = entries(false);
    expect(e.map((x) => x.id).slice(-2)).toEqual([DWARF_GROUP_ID, SPACECRAFT_GROUP_ID]);
    expect(e[e.length - 1]).toMatchObject({ kind: 'group', name: 'Raumsonden', expanded: false });
  });
  it('offen: beide Sonden darunter', () => {
    const e = entries(true);
    expect(e[e.length - 1]).toMatchObject({ kind: 'body', id: 'voyager2', type: 'spacecraft', depth: 0 });
    expect(e[e.length - 3]).toMatchObject({ kind: 'group', expanded: true });
  });
  it('eine fokussierte Sonde öffnet die Gruppe', () => {
    expect(entries(false, 'voyager1').map((x) => x.id)).toContain('voyager1');
  });
  it('ohne Sonden keine Gruppe', () => {
    expect(visibleEntries(bodies, null, false, true).some((x) => x.id === SPACECRAFT_GROUP_ID)).toBe(false);
  });
});

describe('Gruppe „Kometen“ (M10.4)', () => {
  const comets: TreeBody[] = [
    { id: 'halley', name: '1P/Halley', type: 'comet' },
    { id: 'hale-bopp', name: 'Hale-Bopp', type: 'comet' },
  ];
  const all = [...bodies, ...comets, { id: 'voyager1', name: 'Voyager 1', type: 'spacecraft' } as TreeBody];

  it('eingeklappt: Gruppe nach den Zwergplaneten, vor den Raumsonden', () => {
    const e = visibleEntries(all, null, false);
    expect(e.map((x) => x.id).slice(-3)).toEqual([DWARF_GROUP_ID, COMET_GROUP_ID, SPACECRAFT_GROUP_ID]);
    expect(e.find((x) => x.id === COMET_GROUP_ID)).toMatchObject({ kind: 'group', name: 'Kometen', expanded: false });
    expect(e.some((x) => x.id === 'halley')).toBe(false);
  });
  it('offen: beide Kometen unter der Gruppe', () => {
    const e = visibleEntries(all, null, false, false, null, true).map((x) => x.id);
    const i = e.indexOf(COMET_GROUP_ID);
    expect(e.slice(i + 1, i + 3)).toEqual(['halley', 'hale-bopp']);
  });
  it('Fokus auf einen Kometen öffnet die Gruppe', () => {
    expect(visibleEntries(all, 'halley', false).find((x) => x.id === COMET_GROUP_ID)).toMatchObject({ expanded: true });
  });
  it('ohne Kometen keine Gruppe', () => {
    expect(visibleEntries(bodies, null, false, false, null, true).some((x) => x.id === COMET_GROUP_ID)).toBe(false);
  });
});

describe('isEntryHidden', () => {
  const list: TreeBody[] = [...bodies, { id: 'halley', name: 'Halley', type: 'comet' }, { id: 'cassini', name: 'Cassini', type: 'spacecraft' }];
  const off = (id: string, hidden: GroupId[], reveal: string[] = []) => isEntryHidden(id, list, new Set(hidden), new Set(reveal));

  it('Körper und Sonden folgen ihrer Gruppe, Planeten und Sonne nie', () => {
    expect(off('moon', ['moons'])).toBe(true);
    expect(off('halley', ['comets'])).toBe(true);
    expect(off('cassini', ['crafts'])).toBe(true);
    expect(off('charon', ['dwarfs'])).toBe(true);
    expect(off('earth', ['moons', 'dwarfs', 'comets', 'crafts', 'belt'])).toBe(false);
    expect(off('sun', ['moons', 'dwarfs'])).toBe(false);
    expect(off('moon', [])).toBe(false);
  });

  it('Gruppenzeilen und Asteroiden-Treffer', () => {
    expect(off(DWARF_GROUP_ID, ['dwarfs'])).toBe(true);
    expect(off(COMET_GROUP_ID, ['dwarfs'])).toBe(false);
    expect(off(SPACECRAFT_GROUP_ID, ['crafts'])).toBe(true);
    expect(off('asteroid:4', ['belt'])).toBe(true);
    expect(off('asteroid:4', [])).toBe(false);
  });

  it('Fokusobjekt (reveal) ist nie abgedunkelt, sein Geschwister schon', () => {
    expect(off('halley', ['comets'], ['halley'])).toBe(false);
    expect(off('asteroid:4', ['belt'], ['asteroid:4'])).toBe(false);
    expect(off('pluto', ['dwarfs'], ['charon', 'pluto'])).toBe(false);
    expect(off('nix', ['dwarfs'], ['charon', 'pluto'])).toBe(true);
  });
});

describe('Gruppe „Satelliten“ (M14.3, ADR 0011)', () => {
  const all: TreeBody[] = [
    ...bodies,
    { id: 'voyager1', name: 'Voyager 1', type: 'spacecraft' },
    { id: 'jwst', name: 'James Webb (JWST)', type: 'satellite', kind: 'telescope' },
  ];
  const entries = (focus: string | null = null, open = false) => visibleEntries(all, focus ? 'earth' : null, false, false, focus, false, open);

  it('eingeklappt nach den Raumsonden', () => {
    const e = entries();
    expect(e.map((x) => x.id).slice(-2)).toEqual([SPACECRAFT_GROUP_ID, SATELLITE_GROUP_ID]);
    expect(e[e.length - 1]).toMatchObject({ kind: 'group', name: 'Satelliten', expanded: false });
  });
  it('offen: Teleskop darunter', () => {
    expect(entries(null, true).at(-1)).toMatchObject({ kind: 'body', id: 'jwst', type: 'satellite' });
  });
  it('ein fokussierter Satellit öffnet seine Gruppe, nicht die der Sonden', () => {
    const ids = entries('jwst').map((x) => x.id);
    expect(ids).toContain('jwst');
    expect(ids).not.toContain('voyager1');
    expect(ids).toContain('moon'); // Erdsystem
  });
  it('abgedunkelt bei `sats`, außer der gezeigte Satellit', () => {
    const hidden = new Set<GroupId>(['sats']);
    expect(isEntryHidden('jwst', all, hidden, new Set())).toBe(true);
    expect(isEntryHidden(SATELLITE_GROUP_ID, all, hidden, new Set())).toBe(true);
    expect(isEntryHidden('jwst', all, hidden, new Set(['jwst']))).toBe(false);
    expect(isEntryHidden('voyager1', all, hidden, new Set())).toBe(false);
  });
});
