import { describe, expect, it } from 'vitest';
import beltJson from '../../public/data/belt.json';
import { bodies } from '../data/bodies';
import type { BeltData } from '../sim/belt';
import { keyCommand, type TreeBody } from './bodyTree';
import { MAX_HITS, moveHighlight, searchBodies, searchKey, searchSelectable } from './bodySearch';
import { isSelectableIn } from './sandbox';

const ids = (q: string) => searchBodies(q, bodies).map((h) => h.id);

describe('searchBodies', () => {
  it('„ti“: Titan vor Titania (Präfix, Datenreihenfolge)', () => {
    const r = ids('ti');
    expect(r.indexOf('titan')).toBeGreaterThanOrEqual(0);
    expect(r.indexOf('titan')).toBeLessThan(r.indexOf('titania'));
  });

  it('Präfix-Treffer stehen vor Teilstring-Treffern', () => {
    const fx = [
      { id: 'a', name: 'Xab', type: 'dwarf' as const },
      { id: 'b', name: 'Abc', type: 'dwarf' as const },
    ];
    expect(searchBodies('ab', fx).map((h) => h.id)).toEqual(['b', 'a']);
  });

  it('englische id: „earth“ → Erde, „moon“ → Mond, „ganymede“ → Ganymed', () => {
    expect(ids('earth')[0]).toBe('earth');
    expect(ids('moon')[0]).toBe('moon');
    expect(ids('ganymede')).toEqual(['ganymede']);
  });

  it('Groß-/Kleinschreibung und Diakritika egal', () => {
    expect(ids('TITAN')).toEqual(ids('titan'));
    expect(ids('  Titan ')).toEqual(ids('titan'));
    expect(searchBodies('é', [{ id: 'x', name: 'Éris', type: 'dwarf' }]).map((h) => h.id)).toEqual(['x']);
    expect(searchBodies('eris', [{ id: 'x', name: 'Éris', type: 'dwarf' }]).map((h) => h.id)).toEqual(['x']);
  });

  it('leer oder nur Leerzeichen → keine Treffer', () => {
    expect(ids('')).toEqual([]);
    expect(ids('   ')).toEqual([]);
  });

  it('höchstens 8 Treffer', () => {
    const r = ids('a');
    expect(r.length).toBeGreaterThan(0);
    expect(r).toHaveLength(MAX_HITS);
    expect(searchBodies('a', bodies, 3)).toHaveLength(3);
  });

  it('Monde als „Name · Elternkörper“, andere nur Name; keine Gürtel-Einträge', () => {
    expect(searchBodies('titan', bodies)[0].label).toBe('Titan · Saturn');
    expect(searchBodies('erde', bodies)[0].label).toBe('Erde');
    expect(ids('vesta')).toEqual([]);
  });

  it('unbekannter Begriff → keine Treffer', () => {
    expect(ids('zzzz')).toEqual([]);
  });
});

describe('moveHighlight', () => {
  it('zyklisch in beide Richtungen', () => {
    expect(moveHighlight(0, 1, 3)).toBe(1);
    expect(moveHighlight(2, 1, 3)).toBe(0);
    expect(moveHighlight(0, -1, 3)).toBe(2);
    expect(moveHighlight(0, 1, 0)).toBe(0);
  });
});

describe('searchKey', () => {
  it('↑/↓ wechseln, Enter wählt nur mit Treffer, Esc leert', () => {
    expect(searchKey('ArrowDown', 2)).toEqual({ type: 'move', dir: 1 });
    expect(searchKey('ArrowUp', 2)).toEqual({ type: 'move', dir: -1 });
    expect(searchKey('Enter', 2)).toEqual({ type: 'choose' });
    expect(searchKey('Enter', 0)).toBeNull();
    expect(searchKey('Escape', 0)).toEqual({ type: 'clear' });
    expect(searchKey('a', 2)).toBeNull();
  });

  it('globale Tasten sind bei fokussiertem Feld aus', () => {
    const k = { ctrlKey: false, metaKey: false, altKey: false };
    for (const key of ['Escape', '1', 's', ',', '.', '0']) expect(keyCommand({ key, ...k }, true)).toBeNull();
  });
});

describe('searchBodies mit Gürtel (M6.5b)', () => {
  const belt = beltJson as BeltData;
  const hit = (q: string, b: BeltData | null = belt) => searchBodies(q, bodies, MAX_HITS, b);

  it('„vesta“, „4“ und „4 Vesta“ finden 4 Vesta', () => {
    for (const q of ['vesta', '4', '4 Vesta', '4 ves']) expect(hit(q).map((h) => h.id)).toContain('asteroid:4');
    expect(hit('vesta')[0]).toEqual({ id: 'asteroid:4', label: '4 Vesta · Asteroid' });
  });
  it('„4“: Nummer 4 vor 40, 41, … (Präfix, Nummernfolge)', () => {
    expect(hit('4')[0].id).toBe('asteroid:4');
  });
  it('Körper stehen vor Asteroiden, höchstens 8 Treffer gesamt', () => {
    const r = hit('ia');
    expect(r).toHaveLength(MAX_HITS);
    const firstAst = r.findIndex((h) => h.id.startsWith('asteroid:'));
    expect(firstAst).toBeGreaterThan(0);
    expect(r.slice(firstAst).every((h) => h.id.startsWith('asteroid:'))).toBe(true);
    expect(hit('earth').map((h) => h.id)[0]).toBe('earth');
  });
  it('ohne Gürtel keine Asteroiden-Treffer', () => {
    expect(hit('vesta', null)).toEqual([]);
    expect(hit('4', null).filter((h) => h.id.startsWith('asteroid:'))).toEqual([]);
    expect(hit('earth', null).map((h) => h.id)).toEqual(ids('earth'));
  });
  it('Asteroid ohne Namen nur über die Nummer, Label „Nummer · Asteroid“', () => {
    const i = belt.name.findIndex((n) => n === '');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(hit(String(belt.num[i])).find((h) => h.id === `asteroid:${belt.num[i]}`)?.label).toBe(`${belt.num[i]} · Asteroid`);
  });
});

describe('searchBodies mit Raumsonden (M8.3)', () => {
  const belt = beltJson as BeltData;
  const crafts: TreeBody[] = [
    { id: 'voyager1', name: 'Voyager 1', type: 'spacecraft' },
    { id: 'voyager2', name: 'Voyager 2', type: 'spacecraft' },
  ];
  const all = [...bodies, ...crafts];

  it('„voy“ → Voyager 1 und 2, „Name · Raumsonde“', () => {
    expect(searchBodies('voy', all)).toEqual([
      { id: 'voyager1', label: 'Voyager 1 · Raumsonde' },
      { id: 'voyager2', label: 'Voyager 2 · Raumsonde' },
    ]);
  });
  it('Sonden stehen nach den Körpern und vor den Asteroiden', () => {
    const r = searchBodies('voy', all, MAX_HITS, belt).map((h) => h.id);
    expect(r.slice(0, 2)).toEqual(['voyager1', 'voyager2']);
    const mixed = searchBodies('r', all, 40, belt).map((h) => h.id);
    const firstCraft = mixed.indexOf('voyager1');
    const firstAst = mixed.findIndex((id) => id.startsWith('asteroid:'));
    expect(firstCraft).toBeGreaterThan(mixed.indexOf('mars'));
    expect(firstAst).toBeGreaterThan(mixed.indexOf('voyager2'));
  });
});

describe('Suche nur über wählbare Körper (Sandbox)', () => {
  const belt = beltJson as BeltData;
  const all: TreeBody[] = [...bodies, { id: 'voyager1', name: 'Voyager 1', type: 'spacecraft' }];
  const ids = (q: string, active: boolean) => searchSelectable(q, all, belt, (id) => isSelectableIn(active, id)).map((h) => h.id);

  it('in der Sandbox ohne Monde, Asteroiden und Sonden', () => {
    expect(ids('io', true)).not.toContain('io');
    expect(ids('vesta', true)).toEqual([]);
    expect(ids('voy', true)).toEqual([]);
    expect(ids('ma', true)).toEqual(['mars', 'makemake']);
  });

  it('außerhalb wie searchBodies mit Gürtel', () => {
    for (const q of ['io', 'vesta', 'voy', 'ma']) expect(ids(q, false)).toEqual(searchBodies(q, all, MAX_HITS, belt).map((h) => h.id));
  });
});

describe('Suche nach Satelliten (M14.3)', () => {
  const all: TreeBody[] = [
    ...bodies,
    { id: 'jwst', name: 'James Webb (JWST)', type: 'satellite', kind: 'telescope' },
    { id: 'iss', name: 'ISS', type: 'satellite', kind: 'station' },
  ];
  it('„webb“ und „jwst“ finden das Teleskop', () => {
    for (const q of ['webb', 'jwst']) expect(searchBodies(q, all)).toEqual([{ id: 'jwst', label: 'James Webb (JWST) · Weltraumteleskop' }]);
    expect(searchBodies('iss', all)[0]).toEqual({ id: 'iss', label: 'ISS · Raumstation' });
  });
  it('nach den Raumsonden', () => {
    const list: TreeBody[] = [{ id: 'jwst', name: 'James Webb (JWST)', type: 'satellite' }, { id: 'juno', name: 'Juno', type: 'spacecraft' }];
    expect(searchBodies('j', list).map((h) => h.id)).toEqual(['juno', 'jwst']);
  });
});
