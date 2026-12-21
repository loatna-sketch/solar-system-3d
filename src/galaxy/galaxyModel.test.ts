import { describe, expect, it } from 'vitest';
import { BAR_ANGLE_DEG, DISC_SIGMA_Z_KPC, mulberry32, sampleBar, sampleDisk } from './galaxyModel';

const identityFit = (px: number, py: number): [number, number, number] => [px, 0, py];

function image(w: number, h: number, fill: (i: number) => [number, number, number]): Uint8ClampedArray {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const [r, g, b] = fill(i);
    a.set([r, g, b, 255], i * 4);
  }
  return a;
}

describe('sampleDisk', () => {
  it('Ein-Pixel-Bild: alle Punkte liegen in diesem Pixel, mit dessen Farbe', () => {
    const w = 8;
    const h = 8;
    const target = 3 * w + 5; // Pixel (5, 3)
    const img = image(w, h, (i) => (i === target ? [255, 128, 0] : [0, 0, 0]));
    const { positions, colors } = sampleDisk(img, w, h, 500, mulberry32(1), identityFit);
    for (let k = 0; k < 500; k++) {
      expect(positions[k * 3]).toBeGreaterThanOrEqual(5);
      expect(positions[k * 3]).toBeLessThan(6);
      expect(positions[k * 3 + 2]).toBeGreaterThanOrEqual(3);
      expect(positions[k * 3 + 2]).toBeLessThan(4);
      expect(colors[k * 3]).toBeCloseTo(1, 6);
      expect(colors[k * 3 + 1]).toBeCloseTo(128 / 255, 6);
      expect(colors[k * 3 + 2]).toBe(0);
    }
  });

  it('Nullbild: keine Scheibenpunkte', () => {
    const img = image(4, 4, () => [0, 0, 0]);
    expect(sampleDisk(img, 4, 4, 100, mulberry32(1), identityFit).positions.length).toBe(0);
  });

  it('gleicher Seed → gleiche Punkte, anderer Seed → andere', () => {
    const img = image(16, 16, (i) => [i % 256, 50, 50]);
    const a = sampleDisk(img, 16, 16, 200, mulberry32(11), identityFit);
    const b = sampleDisk(img, 16, 16, 200, mulberry32(11), identityFit);
    const c = sampleDisk(img, 16, 16, 200, mulberry32(12), identityFit);
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    expect(Array.from(a.positions)).not.toEqual(Array.from(c.positions));
  });

  it('Anzahl proportional zur Helligkeit (Pixel 3× heller → ≈ 3× so viele Punkte), σ_z = 0,3 kpc ± 5 %', () => {
    const w = 2;
    const h = 1;
    const img = image(w, h, (i) => (i === 0 ? [30, 30, 30] : [90, 90, 90]));
    const n = 40000;
    const { positions } = sampleDisk(img, w, h, n, mulberry32(11), identityFit);
    let right = 0;
    let s2 = 0;
    for (let k = 0; k < n; k++) {
      if (positions[k * 3] >= 1) right++;
      s2 += positions[k * 3 + 1] ** 2;
    }
    expect(right / n).toBeCloseTo(0.75, 1);
    expect(Math.sqrt(s2 / n)).toBeGreaterThan(DISC_SIGMA_Z_KPC * 0.95);
    expect(Math.sqrt(s2 / n)).toBeLessThan(DISC_SIGMA_Z_KPC * 1.05);
  });
});

describe('sampleBar', () => {
  it('Längsachse 27° zur Linie Sonne–GC (± 0,5°), sonnennahes Ende bei l > 0', () => {
    const n = 60000;
    const { positions } = sampleBar(n, mulberry32(11));
    // galaktisch (x, y) = (Szene x, −Szene z)
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (let k = 0; k < n; k++) {
      const x = positions[k * 3];
      const y = -positions[k * 3 + 2];
      sxx += x * x;
      syy += y * y;
      sxy += x * y;
    }
    const axis = 0.5 * Math.atan2(2 * sxy, sxx - syy); // Hauptachse, (−90°, 90°]
    // Das Ende mit x < 0 (zur Sonne hin) muss y > 0 haben: Achse (cos, sin) mit negativem x ⇒ sin/cos < 0 ⇒ axis < 0
    expect(axis).toBeLessThan(0);
    expect((-axis * 180) / Math.PI).toBeCloseTo(BAR_ANGLE_DEG, 0);
    expect(Math.abs((-axis * 180) / Math.PI - BAR_ANGLE_DEG)).toBeLessThan(0.5);
  });

  it('σ längs/quer/Höhe und Farbe', () => {
    const n = 60000;
    const { positions, colors } = sampleBar(n, mulberry32(11));
    let sy = 0;
    for (let k = 0; k < n; k++) sy += positions[k * 3 + 1] ** 2;
    expect(Math.sqrt(sy / n)).toBeCloseTo(0.5, 1);
    expect(colors[0]).toBe(1);
    expect(colors[1]).toBeCloseTo(0xd9 / 255, 6);
    expect(colors[2]).toBeCloseTo(0xa0 / 255, 6);
  });
});
