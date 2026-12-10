import { describe, expect, it } from 'vitest';
import { bodies } from '../data/bodies';
import { keyCommand } from './bodyTree';
import { MAX_HITS, moveHighlight, searchBodies, searchKey } from './bodySearch';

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
    expect(r.length).toBeLessThanOrEqual(MAX_HITS);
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
