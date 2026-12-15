import { describe, expect, it } from 'vitest';
import { bodies } from '../data/bodies';
import { JD_J2000 } from './time';
import { AU_KM, heliocentricPosition, heliocentricState, type Vec3 } from './kepler';
import {
  MAX_STEPS, MAX_STEP_DAYS, MU_SUN, advance, angularMomentum, createState, energy, heliocentricOf, momentum,
  type NBodyState,
} from './nbody';

const YEAR = 365.25;
const norm = (v: ArrayLike<number>) => Math.hypot(v[0], v[1], v[2]);
const angleDeg = (a: Vec3, b: Vec3) =>
  (Math.acos(Math.min(1, Math.max(-1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (norm(a) * norm(b))))) * 180) / Math.PI;
/** `advance` deckelt je Aufruf; wiederholt bis zum Ziel (wie die Frame-Schleife) */
function run(s: NBodyState, target: number): void {
  while (Math.abs(target - s.jd) > 1e-9) advance(s, target);
}
const scale = (s: NBodyState) => s.mu.reduce((acc, m, i) => acc + m * norm(s.v.subarray(3 * i, 3 * i + 3)), 0);

describe('Konstanten', () => {
  it('μ☉ = 2,9591220828e-4 AU³/d²', () => {
    expect(Math.abs(MU_SUN - 2.9591220828e-4)).toBeLessThan(1e-12);
  });
  it('jeder Körper der Sim hat gm, Monde nicht', () => {
    expect(bodies.filter((b) => b.gm !== undefined).map((b) => b.id).sort()).toEqual(
      ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'ceres', 'pluto', 'eris', 'haumea', 'makemake'].sort(),
    );
    expect(AU_KM).toBeGreaterThan(1.49e8);
  });
});

describe('heliocentricState', () => {
  it('Geschwindigkeit weicht < 1 % von der zentralen Differenz der Position ab', () => {
    for (const b of bodies.filter((x) => x.orbit && x.gm !== undefined)) {
      for (const jd of [JD_J2000, JD_J2000 + 5000, JD_J2000 - 9000]) {
        const mu = MU_SUN + (b.gm! * 86400 ** 2) / AU_KM ** 3;
        const { r, v } = heliocentricState(b.orbit!, jd, mu);
        const h = 0.01;
        const p1 = heliocentricPosition(b.orbit!, jd + h), p0 = heliocentricPosition(b.orbit!, jd - h);
        const num = [0, 1, 2].map((k) => (p1[k] - p0[k]) / (2 * h));
        const err = norm([0, 1, 2].map((k) => v[k] - num[k]));
        expect(err / norm(num), b.id).toBeLessThan(0.01);
        expect(norm(r.map((x, k) => x - heliocentricPosition(b.orbit!, jd)[k]))).toBeLessThan(1e-12);
      }
    }
  });
});

describe('nbody', () => {
  it('Zweikörper-Kreisbahn: nach einem Umlauf < 1e-4 AU vom Start', () => {
    const mu = [MU_SUN, 1e-12];
    const a = 1, T = (2 * Math.PI) / Math.sqrt(MU_SUN / a ** 3);
    const state: NBodyState = {
      jd: 0, ids: ['sun', 'p'], mu,
      r: new Float64Array([0, 0, 0, a, 0, 0]), v: new Float64Array([0, 0, 0, 0, Math.sqrt((MU_SUN + 1e-12) / a), 0]),
    };
    run(state, T);
    expect(Math.hypot(state.r[3] - a, state.r[4])).toBeLessThan(1e-4);
  });

  it('Start ist baryzentrisch (Ort, Impuls)', () => {
    const s = createState(JD_J2000);
    expect(norm(momentum(s)) / scale(s)).toBeLessThan(1e-15);
    const com = [0, 1, 2].map((k) => s.mu.reduce((acc, m, i) => acc + m * s.r[3 * i + k], 0));
    expect(norm(com)).toBeLessThan(1e-15);
  });

  it('100 a: |ΔE/E| < 1e-5, Impuls < 1e-12, Drehimpuls < 1e-10 (relativ)', () => {
    const s = createState(JD_J2000);
    const e0 = energy(s), l0 = angularMomentum(s), sc = scale(s);
    let maxE = 0;
    const t0 = performance.now();
    for (let y = 1; y <= 100; y++) {
      run(s, JD_J2000 + y * YEAR);
      maxE = Math.max(maxE, Math.abs((energy(s) - e0) / e0));
    }
    const ms = performance.now() - t0;
    const dl = norm(angularMomentum(s).map((x, k) => x - l0[k])) / norm(l0);
    const dp = norm(momentum(s)) / sc;
    console.log(`100 a: max|ΔE/E| = ${maxE.toExponential(2)}, ΔL/L = ${dl.toExponential(2)}, Δp = ${dp.toExponential(2)}, ${ms.toFixed(0)} ms`);
    expect(maxE).toBeLessThan(1e-5);
    expect(dp).toBeLessThan(1e-12);
    expect(dl).toBeLessThan(1e-10);
  });

  it('n Schritte vorwärts und n zurück: < 1e-9 AU', () => {
    const s = createState(JD_J2000), r0 = s.r.slice();
    run(s, JD_J2000 + 100);
    run(s, JD_J2000);
    let max = 0;
    for (let i = 0; i < r0.length; i++) max = Math.max(max, Math.abs(s.r[i] - r0[i]));
    console.log(`Reversibilität 100 d: ${max.toExponential(2)} AU`);
    expect(max).toBeLessThan(1e-9);
    expect(s.jd).toBe(JD_J2000);
  });

  it('nach 10 a liegt die Richtung aller Körper < 1° neben Kepler', () => {
    const s = createState(JD_J2000);
    run(s, JD_J2000 + 10 * YEAR);
    const out: string[] = [];
    for (const b of bodies.filter((x) => x.orbit && x.gm !== undefined)) {
      const ang = angleDeg(heliocentricOf(s, b.id), heliocentricPosition(b.orbit!, s.jd));
      out.push(`${b.id} ${ang.toFixed(3)}°`);
      expect(ang, b.id).toBeLessThan(1);
    }
    console.log(`10 a vs Kepler: ${out.join(', ')}`);
  });

  it('advance deckelt bei 400 Schritten à 0,1 d und lässt state.jd nachhinken', () => {
    const s = createState(JD_J2000);
    advance(s, JD_J2000 + 1000);
    expect(s.jd).toBeCloseTo(JD_J2000 + MAX_STEPS * MAX_STEP_DAYS, 9);
    advance(s, JD_J2000 - 1000);
    expect(s.jd).toBeCloseTo(JD_J2000, 9);
  });

  it('kleine Sprünge erreichen das Ziel exakt, Δ = 0 tut nichts', () => {
    const s = createState(JD_J2000);
    advance(s, JD_J2000 + 0.3);
    expect(s.jd).toBe(JD_J2000 + 0.3);
    const r = s.r.slice();
    advance(s, s.jd);
    expect(s.r).toEqual(r);
  });
});
