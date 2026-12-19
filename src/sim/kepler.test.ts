import { describe, expect, it } from 'vitest';
import { bodies, type OrbitalElements } from '../data/bodies';
import { elementsAt, heliocentricPosition, orbitPoints, solveKepler, type Vec3 } from './kepler';
import fixture from './__fixtures__/horizons.json';

const orbitOf = (id: string): OrbitalElements => {
  const orbit = bodies.find((b) => b.id === id)?.orbit;
  if (!orbit) throw new Error(`kein Orbit für ${id}`);
  return orbit;
};
const orbiting = bodies.filter((b) => b.orbit);
const DWARF_IDS = new Set(bodies.filter((b) => b.type === 'dwarf').map((b) => b.id));
const JD_1900 = 2415020.5;
const norm = (v: Vec3) => Math.hypot(...v);
const angleDeg = (a: Vec3, b: Vec3) => {
  const cos = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (norm(a) * norm(b));
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
};

describe('solveKepler', () => {
  it('erfüllt E − e·sin E = M für e ∈ [0, 0.9]', () => {
    for (const e of [0, 0.01, 0.2, 0.5, 0.8, 0.9]) {
      for (let M = -Math.PI; M < Math.PI; M += 0.1) {
        const E = solveKepler(M, e);
        expect(E - e * Math.sin(E), `e=${e} M=${M}`).toBeCloseTo(M, 9);
      }
    }
  });

  it('erfüllt E − e·sin E = M für e = 0,995 und 0,9992 (Kometen, 1000 Werte, < 1e-12)', () => {
    for (const e of [0.995, 0.9992]) {
      for (let k = 0; k < 1000; k++) {
        const M = -Math.PI + (2 * Math.PI * k) / 1000;
        const E = solveKepler(M, e, 1e-14);
        expect(Math.abs(E - e * Math.sin(E) - M), `e=${e} M=${M}`).toBeLessThan(1e-12);
      }
    }
  });

  it('liefert E = M für Kreisbahnen', () => {
    expect(solveKepler(1.234, 0)).toBe(1.234);
  });
});

describe('heliocentricPosition', () => {
  it.each(orbiting)('$id bleibt zwischen Perihel und Aphel', ({ orbit }) => {
    for (let jd = 2396758.5; jd < 2469807.5; jd += 997) {
      const { a, e } = elementsAt(orbit!, jd);
      const r = norm(heliocentricPosition(orbit!, jd));
      expect(r).toBeGreaterThanOrEqual(a * (1 - e) - 1e-9);
      expect(r).toBeLessThanOrEqual(a * (1 + e) + 1e-9);
    }
  });

  // JPL gibt für Tabelle 1 Fehler bis ~600″ (Saturn) an; ein Formelfehler läge um Größenordnungen darüber.
  it.each(fixture.samples.filter((s) => !DWARF_IDS.has(s.id)))('$id @ JD $jd stimmt mit JPL Horizons überein', ({ id, jd, x, y, z }) => {
    const ref: Vec3 = [x, y, z];
    const pos = heliocentricPosition(orbitOf(id), jd);
    expect(angleDeg(pos, ref)).toBeLessThan(0.25);
    expect(Math.abs(norm(pos) - norm(ref)) / norm(ref)).toBeLessThan(0.01);
  });
});

// Gefittete Mittelelemente (ADR 0003, Gültigkeit 1900–2050): 1950–2050 Richtung < 1°, Abstand < 1 %; 1850 (extrapoliert) < 3°
describe('Zwergplaneten gegen Horizons', () => {
  const samples = fixture.samples.filter((s) => DWARF_IDS.has(s.id));
  it('hat alle Samples (5 Körper × 5 Zeitpunkte)', () => expect(samples).toHaveLength(25));
  it.each(samples)('$id @ JD $jd', ({ id, jd, x, y, z }) => {
    const ref: Vec3 = [x, y, z];
    const pos = heliocentricPosition(orbitOf(id), jd);
    const extrapolated = jd < JD_1900;
    expect(angleDeg(pos, ref)).toBeLessThan(extrapolated ? 3 : 1);
    if (!extrapolated) expect(Math.abs(norm(pos) - norm(ref)) / norm(ref)).toBeLessThan(0.01);
  });
});

describe('orbitPoints', () => {
  it('enthält das Perihel und liegt auf der Ellipse', () => {
    const orbit = orbitOf('mars');
    const jd = 2451545.0;
    const { a, e } = elementsAt(orbit, jd);
    const pts = orbitPoints(orbit, jd, 64);
    expect(pts).toHaveLength(64);
    expect(norm(pts[0])).toBeCloseTo(a * (1 - e), 12);
    for (const p of pts) {
      expect(norm(p)).toBeGreaterThanOrEqual(a * (1 - e) - 1e-12);
      expect(norm(p)).toBeLessThanOrEqual(a * (1 + e) + 1e-12);
    }
  });
});

describe('libration', () => {
  it('verschiebt L um amp·sin(…) und wirkt nur mit dem Feld', () => {
    const base = orbitOf('mars');
    const jd = 2451545.0 + 36525 * 0.1; // T = 0,1 → 10 Jahre
    const lib = { ...base, libration: { amp: 10, periodYears: 40, phase: 0 } };
    const dM = (elementsAt(lib, jd).M - elementsAt(base, jd).M) * (180 / Math.PI);
    expect(dM).toBeCloseTo(10, 6); // sin(2π·10/40) = 1
    expect(elementsAt({ ...base, libration: { amp: 0, periodYears: 40, phase: 0 } }, jd).M).toBe(elementsAt(base, jd).M);
  });
});
