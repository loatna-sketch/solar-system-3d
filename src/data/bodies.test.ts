/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bodies } from './bodies';

// Vite listet die Dateien zur Build-/Testzeit (ohne sie zu laden)
const textureFiles = new Set(
  Object.keys(import.meta.glob('../../public/textures/*', { query: '?url' })).map((path) => path.split('/').pop()),
);
const textureExists = (file: string) => textureFiles.has(file);

/** Breite × Höhe aus dem WebP-Header (VP8 lossy, VP8L lossless oder VP8X extended) */
function webpSize(file: string): [number, number] {
  const buf = readFileSync(new URL(`../../public/textures/${file}`, import.meta.url));
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') throw new Error(`${file}: kein WebP`);
  const fourcc = buf.toString('ascii', 12, 16);
  if (fourcc === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  if (fourcc === 'VP8X') return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
  if (fourcc === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
  }
  throw new Error(`${file}: unbekannter Chunk ${fourcc}`);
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

  it.each(usgs.map((b) => [b.id, b.texture!] as const))('%s: %s ist ein 2048×1024-WebP unter 1 MB', (_id, file) => {
    expect(webpSize(file)).toEqual([2048, 1024]);
    expect(readFileSync(new URL(`../../public/textures/${file}`, import.meta.url)).length).toBeLessThan(1024 * 1024);
  });
});

describe('Texturformat und Startgröße (M10.2)', () => {
  const dir = new URL('../../public/textures/', import.meta.url);
  const sizeOf = (file: string) => readFileSync(new URL(file, dir)).length;

  it('jede Textur in bodies.json endet auf .webp, das Ring-PNG ausgenommen', () => {
    const files = bodies.flatMap((b) => [b.texture, b.rings?.texture]).filter((f): f is string => !!f);
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) expect(f, f).toMatch(f === '2k_saturn_ring_alpha.png' ? /\.png$/ : /\.webp$/);
  });

  it('keine JPG-Dateien mehr in public/textures', () => {
    expect([...textureFiles].filter((f) => f?.endsWith('.jpg'))).toEqual([]);
  });

  it('Start-Texturen (Sonne, acht Planeten, Saturnring, Sternhimmel) < 1,6 MB', () => {
    const start = [...bodies.filter((b) => b.type === 'star' || b.type === 'planet').map((b) => b.texture!), '2k_saturn_ring_alpha.png', '2k_stars_milky_way.webp'];
    const total = start.reduce((sum, f) => sum + sizeOf(f), 0);
    expect(total).toBeLessThan(1.6 * 1024 * 1024);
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
