import { describe, expect, it } from 'vitest';
import { bodies } from './bodies';

// Vite listet die Dateien zur Build-/Testzeit (ohne sie zu laden)
const textureFiles = new Set(
  Object.keys(import.meta.glob('../../public/textures/*', { query: '?url' })).map((path) => path.split('/').pop()),
);
const textureExists = (file: string) => textureFiles.has(file);

const ELEMENT_KEYS = ['a', 'e', 'I', 'L', 'longPeri', 'longNode'] as const;

describe('bodies.json', () => {
  it('hat genau einen Stern, acht Planeten und fünf Zwergplaneten', () => {
    expect(bodies.filter((b) => b.type === 'star')).toHaveLength(1);
    expect(bodies.filter((b) => b.type === 'planet')).toHaveLength(8);
    expect(bodies.filter((b) => b.type === 'dwarf').map((b) => b.id)).toEqual(['ceres', 'pluto', 'eris', 'haumea', 'makemake']);
  });

  it('hat eindeutige IDs', () => {
    expect(new Set(bodies.map((b) => b.id)).size).toBe(bodies.length);
  });

  it.each(bodies)('$id hat plausible Werte', (b) => {
    expect(['star', 'planet', 'dwarf', 'moon']).toContain(b.type);
    expect(b.name.length).toBeGreaterThan(0);
    expect(b.radiusKm).toBeGreaterThan(0);
    expect(b.color).toMatch(/^#[0-9a-f]{6}$/i);
    if (b.texture) expect(textureExists(b.texture), b.texture).toBe(true);
    else expect(['dwarf', 'moon'], 'nur Zwergplaneten und Monde ohne Textur').toContain(b.type);
    expect(b.pole.ra).toBeGreaterThanOrEqual(0);
    expect(b.pole.ra).toBeLessThan(360);
    expect(Math.abs(b.pole.dec)).toBeLessThanOrEqual(90);
    expect(Number.isFinite(b.rotation.w0) && b.rotation.rate !== 0).toBe(true);
    if (b.rings) {
      expect(textureExists(b.rings.texture), b.rings.texture).toBe(true);
      expect(b.rings.innerKm).toBeGreaterThan(b.radiusKm);
      expect(b.rings.outerKm).toBeGreaterThan(b.rings.innerKm);
    }
    if (b.type === 'star') {
      expect(b.orbit).toBeUndefined();
      return;
    }
    expect(b.orbit).toBeDefined();
    for (const key of ELEMENT_KEYS) {
      const el = b.orbit![key];
      expect(el, key).toHaveLength(2);
      expect(el.every(Number.isFinite), key).toBe(true);
    }
    expect(b.orbit!.a[0]).toBeGreaterThan(0);
    expect(b.orbit!.e[0]).toBeGreaterThanOrEqual(0);
    expect(b.orbit!.e[0]).toBeLessThan(1);
  });
});

describe('Monde in bodies.json', () => {
  const moons = bodies.filter((b) => b.type === 'moon');
  const byId = new Map(bodies.map((b) => [b.id, b]));

  it('hat 31 Monde, nur Monde haben einen parent', () => {
    expect(moons).toHaveLength(31);
    expect(bodies.filter((b) => b.parent).map((b) => b.id)).toEqual(moons.map((b) => b.id));
  });

  it.each(moons)('$id hat einen Elternkörper ohne eigenen parent, Pol des Elternkörpers und plausible Bahn', (m) => {
    const parent = byId.get(m.parent!);
    expect(parent, 'parent existiert').toBeDefined();
    expect(parent!.parent, 'parent hat selbst keinen').toBeUndefined();
    expect(['planet', 'dwarf']).toContain(parent!.type);
    expect(m.pole).toEqual(parent!.pole);
    expect(m.radiusKm).toBeLessThan(parent!.radiusKm);
    // Bahn innerhalb des Einflussbereichs (Hill-Sphäre ≈ 0,1–0,5 AU für Jupiter/Saturn, sonst kleiner)
    expect(m.orbit!.a[0]).toBeLessThan(0.1);
    expect(m.orbit!.a[0] * (1 - m.orbit!.e[0])).toBeGreaterThan((parent!.radiusKm / 1.495978707e8) * 1.05);
  });

  it('massRatio nur bei Mond und Charon', () => {
    expect(bodies.filter((b) => b.massRatio !== undefined).map((b) => [b.id, b.massRatio])).toEqual([
      ['moon', 0.0123000371],
      ['charon', 0.1218],
    ]);
  });
});
