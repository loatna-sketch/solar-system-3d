import { describe, expect, it } from 'vitest';
import beltJson from '../../public/data/belt.json';
import { asteroidId, asteroidRadiusKm, beltOrbit, beltPosition, parseAsteroidId, propagateBelt, type BeltData } from './belt';
import { heliocentricPosition } from './kepler';

const belt = beltJson as BeltData;

describe('Asteroidengürtel: Daten', () => {
  it('hat 5000 Asteroiden und gleich lange Arrays', () => {
    expect(belt.count).toBe(5000);
    for (const k of ['num', 'name', 'H', 'a', 'e', 'I', 'node', 'longPeri', 'L', 'n'] as const) expect(belt[k]).toHaveLength(5000);
  });
  it('a im Bereich, e < 1, ohne Ceres, Nummern aufsteigend und eindeutig', () => {
    for (let i = 0; i < belt.count; i++) {
      expect(belt.a[i]).toBeGreaterThan(2.06);
      expect(belt.a[i]).toBeLessThan(3.28);
      expect(belt.e[i]).toBeGreaterThanOrEqual(0);
      expect(belt.e[i]).toBeLessThan(1);
      expect(Number.isFinite(belt.H[i])).toBe(true);
      expect(belt.n[i]).toBeGreaterThan(0);
      if (i > 0) expect(belt.num[i]).toBeGreaterThan(belt.num[i - 1]);
    }
    expect(belt.num).not.toContain(1);
  });
  it('n passt zu a (Kepler, rel. < 1e-6)', () => {
    for (let i = 0; i < belt.count; i += 25) expect(Math.abs(belt.n[i] / (0.9856076686 / belt.a[i] ** 1.5) - 1)).toBeLessThan(1e-6);
  });
  it('enthält Nummer, Name und H (4 Vesta)', () => {
    const i = belt.num.indexOf(4);
    expect(belt.name[i]).toBe('Vesta');
    expect(belt.H[i]).toBeCloseTo(3.25, 2);
  });
});

describe('propagateBelt', () => {
  const jds = [2451545, 2461200.5, 2469000.3];
  it.each(jds)('= heliocentricPosition für 10 Datensätze (JD %f, < 1e-9 AU)', (jd) => {
    const out = new Float64Array(3 * belt.count);
    propagateBelt(belt, jd, out);
    for (let s = 0; s < 10; s++) {
      const i = s * 499;
      const ref = heliocentricPosition(beltOrbit(belt, i), jd);
      for (let c = 0; c < 3; c++) expect(Math.abs(out[3 * i + c] - ref[c])).toBeLessThan(1e-9);
    }
  });
  it('liefert zur Epoche Abstände zwischen Perihel und Aphel', () => {
    const out = new Float64Array(3 * belt.count);
    propagateBelt(belt, belt.epochJd, out);
    for (let i = 0; i < belt.count; i += 50) {
      const r = Math.hypot(out[3 * i], out[3 * i + 1], out[3 * i + 2]);
      expect(r).toBeGreaterThanOrEqual(belt.a[i] * (1 - belt.e[i]) - 1e-6);
      expect(r).toBeLessThanOrEqual(belt.a[i] * (1 + belt.e[i]) + 1e-6);
    }
  });
  it('Kirkwood-Lücke 3:1 (a 2,49–2,51) ist < 30 % der Nachbarintervalle dünn besetzt', () => {
    const count = (lo: number, hi: number) => belt.a.filter((a) => a >= lo && a < hi).length;
    const gap = count(2.49, 2.51);
    const neighbours = (count(2.45, 2.47) + count(2.53, 2.55)) / 2;
    expect(gap).toBeLessThan(0.3 * neighbours);
  });
});

describe('asteroidRadiusKm', () => {
  it('H 3,3 → Durchmesser 700–800 km (ADR)', () => {
    const d = 2 * asteroidRadiusKm(3.3);
    expect(d).toBeGreaterThan(700);
    expect(d).toBeLessThan(800);
  });
  it('H +5 → Radius ÷ 10', () => expect(asteroidRadiusKm(13) / asteroidRadiusKm(8)).toBeCloseTo(0.1, 12));
});

describe('beltPosition (double, Fokus-Asteroid)', () => {
  it.each([2451545, 2461200.5, 2469000.3])('= heliocentricPosition (< 1e-9 AU) und = propagateBelt (JD %f)', (jd) => {
    const out = new Float64Array(3 * belt.count);
    propagateBelt(belt, jd, out);
    for (const i of [0, 2, 1234, 4999]) {
      const p = beltPosition(belt, i, jd);
      const ref = heliocentricPosition(beltOrbit(belt, i), jd);
      for (let k = 0; k < 3; k++) {
        expect(Math.abs(p[k] - ref[k])).toBeLessThan(1e-9);
        expect(p[k]).toBe(out[3 * i + k]);
      }
    }
  });
  it('Asteroiden-ID: Hin- und Rückweg, fremde IDs → null', () => {
    expect(parseAsteroidId(asteroidId(4))).toBe(4);
    for (const bad of ['earth', 'asteroid:', 'asteroid:x', 'asteroid:-3', 'asteroid:1.5']) expect(parseAsteroidId(bad)).toBeNull();
  });
  it('H = 3,3, p = 0,15 → Durchmesser 700–800 km, Radius also 350–400 km (Vesta; real D = 525 km)', () => {
    const r = asteroidRadiusKm(3.3);
    expect(2 * r).toBeGreaterThan(700);
    expect(2 * r).toBeLessThan(800);
  });
});
