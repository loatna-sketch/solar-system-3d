/// <reference types="node" />
import { statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GC_PIXEL, IMAGE_SIZE, PIXELS_PER_KPC, R0_KPC, SUN_PIXEL, discCorners, pixelToGalactocentric, pixelToScene } from './galaxyFit';

describe('Einpassung der Galaxie-Illustration', () => {
  it('Sonnen-Pixel ↦ (−R0, 0), GC-Pixel ↦ (0, 0) (< 0,01 kpc)', () => {
    const sun = pixelToGalactocentric(...SUN_PIXEL);
    expect(Math.abs(sun.x + R0_KPC)).toBeLessThan(0.01);
    expect(Math.abs(sun.y)).toBeLessThan(0.01);
    const gc = pixelToGalactocentric(...GC_PIXEL);
    expect(Math.abs(gc.x)).toBeLessThan(0.01);
    expect(Math.abs(gc.y)).toBeLessThan(0.01);
  });
  it('Szene: Sonne bei (−R0, 0, 0), GC im Ursprung', () => {
    const [x, y, z] = pixelToScene(...SUN_PIXEL);
    expect(x).toBeCloseTo(-R0_KPC, 2);
    expect(y).toBe(0);
    expect(Math.abs(z)).toBeLessThan(0.01);
  });
  it('keine Spiegelung: Bild links der Sonne = l = 90° (+y galaktisch), Bild oben = Richtung GC (+x)', () => {
    const left = pixelToGalactocentric(SUN_PIXEL[0] - 100, SUN_PIXEL[1]);
    expect(left.y).toBeGreaterThan(0.5);
    const up = pixelToGalactocentric(SUN_PIXEL[0], SUN_PIXEL[1] - 100);
    expect(up.x - -R0_KPC).toBeGreaterThan(0.5);
  });
  it('Maßstab plausibel (≈ 48,6 px/kpc, Scheibe ≈ 42 kpc breit)', () => {
    expect(PIXELS_PER_KPC).toBeGreaterThan(46);
    expect(PIXELS_PER_KPC).toBeLessThan(51);
    const [a, b] = discCorners();
    expect(Math.hypot(b[0] - a[0], b[2] - a[2])).toBeCloseTo(IMAGE_SIZE / PIXELS_PER_KPC, 9);
  });
});

describe('Galaxie-Bild', () => {
  it('milky-way.webp existiert und ist ≤ 800 KB', () => {
    const size = statSync(new URL('../../public/textures/milky-way.webp', import.meta.url)).size;
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThanOrEqual(800 * 1024);
  });
});
