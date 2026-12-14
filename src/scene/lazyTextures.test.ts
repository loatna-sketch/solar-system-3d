import { describe, expect, it } from 'vitest';
import { bodies } from '../data/bodies';
import { lazyTextureIds } from './lazyTextures';

describe('lazyTextureIds', () => {
  it('Übersicht: keine', () => {
    expect(lazyTextureIds(null, bodies, new Set())).toEqual([]);
  });

  it('Jupiter: die vier Galileer', () => {
    expect(lazyTextureIds('jupiter', bodies, new Set()).sort()).toEqual(['callisto', 'europa', 'ganymede', 'io']);
  });

  it('Pluto: Pluto + Charon', () => {
    expect(lazyTextureIds('pluto', bodies, new Set()).sort()).toEqual(['charon', 'pluto']);
  });

  it('zweiter Aufruf: leer', () => {
    const loaded = new Set<string>();
    expect(lazyTextureIds('jupiter', bodies, loaded)).not.toEqual([]);
    expect(lazyTextureIds('jupiter', bodies, loaded)).toEqual([]);
  });

  it('Planeten und Sonne nie (auch ohne Monde mit Textur)', () => {
    for (const sys of ['sun', 'earth', 'saturn', 'mars', 'neptune', 'uranus']) {
      const ids = lazyTextureIds(sys, bodies, new Set());
      for (const id of ids) expect(['planet', 'star']).not.toContain(bodies.find((b) => b.id === id)!.type);
    }
    expect(lazyTextureIds('sun', bodies, new Set())).toEqual([]);
  });
});
