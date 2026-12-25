import { describe, expect, it } from 'vitest';
import { bodies, comets } from '../data/bodies';
import { heliocentricPosition, type Vec3 } from './kepler';
import { comaRadiusAu, cometOrbit, DUST_BETA, dustCurvature, dustHalfWidth, dustTailCurve, ionHalfWidth, tailFade, tailLengthAu, tailProfile } from './comet';
import fixture from './__fixtures__/horizons-comets.json';

const norm = (v: Vec3) => Math.hypot(...v);
const angleDeg = (a: Vec3, b: Vec3) => {
  const cos = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (norm(a) * norm(b));
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
};

describe('Kometen-Daten', () => {
  it('sechs Kometen, e < 1, q > 0, Tp endlich, ids eindeutig ohne Kollision mit bodies', () => {
    expect(comets.map((c) => c.id).sort()).toEqual(['67p', 'encke', 'hale-bopp', 'halley', 'neowise', 'swift-tuttle']);
    const ids = new Set(bodies.map((b) => b.id));
    for (const c of comets) {
      expect(c.e, c.id).toBeLessThan(1);
      expect(c.e, c.id).toBeGreaterThan(0);
      expect(c.q, c.id).toBeGreaterThan(0);
      expect(Number.isFinite(c.tpJd), c.id).toBe(true);
      expect(ids.has(c.id), c.id).toBe(false);
    }
    expect(new Set(comets.map((c) => c.id)).size).toBe(comets.length);
  });
});

describe('cometOrbit', () => {
  it('a = q/(1−e), L-Rate = n', () => {
    const o = cometOrbit({ q: 0.5, e: 0.9, i: 10, node: 20, peri: 30, tpJd: 2451545 });
    expect(o.a[0]).toBeCloseTo(5, 12);
    expect(o.L[0]).toBeCloseTo(50, 12); // J2000 = Tp
    expect(o.L[1]).toBeCloseTo((0.9856076686 / 5 ** 1.5) * 36525, 9);
    expect(o.longPeri[0]).toBe(50);
  });

  it.each(comets.map((c) => [c.id, c] as const))('%s: r(Tp) = q', (_id, c) => {
    const r = norm(heliocentricPosition(cometOrbit(c), c.tpJd));
    expect(Math.abs(r - c.q) / c.q).toBeLessThan(1e-9);
  });

  it('Horizons-Vektoren: Richtung < 1°, Abstand < 2 % (Tp, ± 30 d, ± 1 a, ± 5 a)', () => {
    for (const s of fixture.samples) {
      const c = comets.find((k) => k.id === s.id)!;
      const p = heliocentricPosition(cometOrbit(c), s.jd);
      const ref: Vec3 = [s.x, s.y, s.z];
      const dt = s.jd - c.tpJd;
      // Ausnahme: 67P (P = 6,4 a) bei Tp + 5 a (≈ 0,8 Perioden, Jupiter-Störung): gemessen 2,09° / 8,6 %; die feste Ellipse kann das nicht (ADR 0007, „genähert“)
      const perturbed = s.id === '67p' && dt > 4 * 365;
      const maxAng = perturbed ? 3 : 1;
      const maxDist = perturbed ? 0.1 : 0.02;
      const ang = angleDeg(p, ref);
      const dist = Math.abs(norm(p) - norm(ref)) / norm(ref);
      const label = `${s.id} Δt=${dt.toFixed(0)} d: ${ang.toFixed(3)}° ${(dist * 100).toFixed(2)} %`;
      expect(ang, label).toBeLessThan(maxAng);
      expect(dist, label).toBeLessThan(maxDist);
    }
    expect(fixture.samples.length).toBe(comets.length * 7);
  });
});

describe('Schweif', () => {
  it('tailLengthAu: Hale-Bopp q 0,91 AU ≈ 0,60 AU, Halley q 0,59 AU ≈ 0,29 AU (ADR)', () => {
    const hb = comets.find((c) => c.id === 'hale-bopp')!;
    const hl = comets.find((c) => c.id === 'halley')!;
    expect(Math.abs(tailLengthAu(hb.tailAu1, hb.q) - 0.6)).toBeLessThan(0.01);
    expect(Math.abs(tailLengthAu(hl.tailAu1, hl.q) - 0.29)).toBeLessThan(0.01);
  });
  it('tailLengthAu: Deckel bei r < 0,3 AU', () => {
    expect(tailLengthAu(0.15, 0.1)).toBeCloseTo(0.15 / 0.09, 12);
  });
  it('tailFade: 1 bis 3 AU, 0 ab 5 AU, monoton', () => {
    for (const r of [0.2, 1, 2, 3]) expect(tailFade(r)).toBe(1);
    expect(tailFade(4)).toBeCloseTo(0.5, 12);
    expect(tailFade(5)).toBe(0);
    expect(tailFade(40)).toBe(0);
    expect(tailFade(3.5)).toBeGreaterThan(tailFade(4.5));
  });
});

describe('Staubschweif (M10.8)', () => {
  const p: Vec3 = [0.5, -0.6, 0.3];
  const v: Vec3 = [0.4, 0.5, 0.1];
  const L = 0.4;
  const u = p.map((x) => x / norm(p)) as Vec3;
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** Abweichung von der Sonnenrichtung */
  const lag = (q: Vec3) => u.map((x, i) => q[i] - x * dot(q, u)) as Vec3;

  it('beginnt am Kern, Länge entlang û = L', () => {
    const c = dustTailCurve(p, v, L, DUST_BETA, 20);
    expect(c).toHaveLength(21);
    expect(norm(c[0])).toBe(0);
    expect(dot(c[20], u)).toBeCloseTo(L, 12);
  });
  it('Tangente am Kern = von der Sonne weg (< 0,1° bei s = L/1000)', () => {
    expect(angleDeg(dustTailCurve(p, v, L, DUST_BETA, 1000)[1], p)).toBeLessThan(0.1);
  });
  it('krümmt gegen die Bewegung', () => {
    const c = dustTailCurve(p, v, L, DUST_BETA, 16);
    for (let i = 1; i <= 16; i++) expect(dot(lag(c[i]), v)).toBeLessThan(0);
  });
  it('Rückstand κ·s², monoton in s und β', () => {
    const c = dustTailCurve(p, v, L, DUST_BETA, 16);
    for (let i = 1; i <= 16; i++) {
      const s = (L * i) / 16;
      expect(norm(lag(c[i]))).toBeCloseTo(dustCurvature(DUST_BETA, norm(p), L) * s * s, 12);
      expect(norm(lag(c[i]))).toBeGreaterThan(norm(lag(c[i - 1])));
    }
    expect(norm(lag(dustTailCurve(p, v, L, 1.2, 4)[4]))).toBeGreaterThan(norm(lag(dustTailCurve(p, v, L, 0.4, 4)[4])));
  });
  it('β = 0 (Ionenschweif) und v ∥ p: gerade von der Sonne weg', () => {
    for (const c of [dustTailCurve(p, v, L, 0, 8), dustTailCurve(p, p, L, DUST_BETA, 8)]) {
      for (const q of c) expect(norm(lag(q))).toBeLessThan(1e-12);
      expect(dot(c[8], u)).toBeCloseTo(L, 12);
    }
  });
  it('Deckel: Rückstand am Ende ≤ halbe Länge', () => {
    const c = dustTailCurve([0.3, 0, 0], [0, 1, 0], 2, DUST_BETA, 4);
    expect(Math.abs(c[4][1])).toBeCloseTo(1, 12);
  });
  it('out wird wiederverwendet und gekürzt', () => {
    const out = dustTailCurve(p, v, L, DUST_BETA, 8);
    const first = out[1];
    expect(dustTailCurve(p, v, L, DUST_BETA, 4, out)).toHaveLength(5);
    expect(out[1]).toBe(first);
  });
});

describe('Profil, Breiten, Koma (M10.8)', () => {
  it('tailProfile: 1 → 0, monoton fallend, Integral endlich', () => {
    expect(tailProfile(0)).toBe(1);
    expect(tailProfile(1)).toBeCloseTo(0, 12);
    let sum = 0;
    for (let i = 0; i < 100; i++) {
      expect(tailProfile((i + 1) / 100)).toBeLessThan(tailProfile(i / 100));
      sum += tailProfile(i / 100) / 100;
    }
    expect(sum).toBeGreaterThan(0);
    expect(sum).toBeLessThan(0.5); // steiler als linear
  });
  it('Staub breiter als Ionen; Fächer wächst mit der Länge', () => {
    for (const t of [0, 0.5, 1]) expect(dustHalfWidth(t, 0.1)).toBeGreaterThan(ionHalfWidth(t));
    expect(dustHalfWidth(1, 0.4)).toBeGreaterThan(dustHalfWidth(1, 0.1));
  });
  it('comaRadiusAu: monoton in 1/r', () => {
    for (let r = 0.3; r < 5; r += 0.1) expect(comaRadiusAu(0.1, r)).toBeGreaterThan(comaRadiusAu(0.1, r + 0.1));
  });
});
