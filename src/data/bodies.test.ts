/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bodies } from './bodies';

// Vite listet die Dateien zur Build-/Testzeit (ohne sie zu laden)
const textureFiles = new Set(
  Object.keys(import.meta.glob('../../public/textures/*', { query: '?url' })).map((path) => path.split('/').pop()),
);
const textureExists = (file: string) => textureFiles.has(file);

/** Breite × Höhe aus dem JPEG-Header (erster SOFn-Marker) */
function jpegSize(file: string): [number, number] {
  const buf = readFileSync(new URL(`../../public/textures/${file}`, import.meta.url));
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) throw new Error(`${file}: kein JPEG-Marker bei ${i}`);
    const marker = buf[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + buf.readUInt16BE(i + 2);
  }
  throw new Error(`${file}: kein SOF-Marker`);
}

const ELEMENT_KEYS = ['a', 'e', 'I', 'L', 'longPeri', 'longNode'] as const;

describe('Tönung der Mosaike (M7.2)', () => {
  it('tintTexture bei allen usgs_*-Mosaiken außer Triton, sonst nirgends', () => {
    const tinted = bodies.filter((b) => b.tintTexture).map((b) => b.id).sort();
    const expected = bodies.filter((b) => b.texture?.startsWith('usgs_') && b.id !== 'triton').map((b) => b.id).sort();
    expect(tinted).toEqual(expected);
    expect(tinted).toHaveLength(14);
  });
});

describe('USGS-Texturen (M6.6)', () => {
  const usgs = bodies.filter((b) => b.texture?.startsWith('usgs_'));

  it('15 Körper: Galileische Monde, Saturnmonde, Titan, Phobos, Triton, Ceres, Pluto, Charon', () => {
    expect(usgs.map((b) => b.id).sort()).toEqual(
      ['callisto', 'ceres', 'charon', 'dione', 'enceladus', 'europa', 'ganymede', 'iapetus', 'io', 'phobos', 'pluto', 'rhea', 'tethys', 'titan', 'triton'].sort(),
    );
  });

  it.each(usgs.map((b) => [b.id, b.texture!] as const))('%s: %s ist ein 2048×1024-JPEG unter 1 MB', (_id, file) => {
    expect(jpegSize(file)).toEqual([2048, 1024]);
    expect(readFileSync(new URL(`../../public/textures/${file}`, import.meta.url)).length).toBeLessThan(1024 * 1024);
  });
});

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
    if (m.id !== 'moon') expect(m.pole).toEqual(parent!.pole); // Erdmond: eigener IAU-Pol (M6.6)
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
