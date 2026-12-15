import { describe, expect, it } from 'vitest';
import { bodies } from '../data/bodies';
import { JD_J2000 } from './time';
import { AU_KM, heliocentricPosition, heliocentricState, type Vec3 } from './kepler';
import {
  MASS_LEVELS, MAX_STEPS, MAX_STEP_DAYS, MU_SUN, advance, angularMomentum, createState, energy, heliocentricOf, heliocentricVelocityOf,
  massFactorOf, momentum, setMassFactor, stepMassLevel,
  VISITOR_ID, VISITOR_START_AU, VISITOR_VELOCITY_KMS, addVisitor, removeVisitor,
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
      jd: 0, ids: ['sun', 'p'], mu, baseMu: [...mu], factor: [1, 1],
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

describe('Massefaktor (M8.7)', () => {
  it('Stufen ×0 … ×1000: kein Wert unter ×0 oder über ×1000', () => {
    expect(MASS_LEVELS).toEqual([0, 0.1, 1, 10, 100, 1000]);
    expect(stepMassLevel(1, 1)).toBe(10);
    expect(stepMassLevel(1, -1)).toBe(0.1);
    expect(stepMassLevel(0.1, -1)).toBe(0);
    expect(stepMassLevel(0, -1)).toBe(0);
    expect(stepMassLevel(1000, 1)).toBe(1000);
    let k = 1;
    for (let i = 0; i < 20; i++) k = stepMassLevel(k, 1);
    expect(k).toBe(1000);
    for (let i = 0; i < 20; i++) k = stepMassLevel(k, -1);
    expect(k).toBe(0);
    expect(stepMassLevel(3, 1)).toBe(10); // zwischen den Stufen: erst einrasten (3 → 1), dann eine Stufe
  });

  it('setMassFactor skaliert μ und klemmt auf [0, 1000]; Ort und Geschwindigkeit bleiben', () => {
    const s = createState(JD_J2000);
    const i = s.ids.indexOf('jupiter');
    const base = s.mu[i], r = s.r.slice(), v = s.v.slice();
    setMassFactor(s, 'jupiter', 10);
    expect(s.mu[i]).toBeCloseTo(10 * base, 18);
    expect(massFactorOf(s, 'jupiter')).toBe(10);
    setMassFactor(s, 'jupiter', 5000);
    expect(massFactorOf(s, 'jupiter')).toBe(1000);
    setMassFactor(s, 'jupiter', -3);
    expect(s.mu[i]).toBe(0);
    expect(s.r).toEqual(r);
    expect(s.v).toEqual(v);
    expect(massFactorOf(s, 'saturn')).toBe(1);
    expect(() => setMassFactor(s, 'xyz', 2)).toThrow();
  });

  it('heliocentricVelocityOf: Erde ≈ 29,8 km/s', () => {
    const s = createState(JD_J2000);
    const v = heliocentricVelocityOf(s, 'earth');
    expect((Math.hypot(v[0], v[1], v[2]) * AU_KM) / 86400).toBeGreaterThan(29);
    expect((Math.hypot(v[0], v[1], v[2]) * AU_KM) / 86400).toBeLessThan(30.6);
  });

  it('Jupiter ×1000 (≈ 1 M☉): Sonne–Jupiter bleibt 50 a lang beschränkt (Doppelstern), ×1 zum Vergleich', () => {
    const run50 = (k: number) => {
      const s = createState(JD_J2000);
      setMassFactor(s, 'jupiter', k);
      let min = Infinity, max = 0;
      for (let y = 1; y <= 50; y++) {
        run(s, JD_J2000 + y * YEAR);
        const d = norm(heliocentricOf(s, 'jupiter'));
        min = Math.min(min, d);
        max = Math.max(max, d);
      }
      return { min, max };
    };
    const m = run50(1000);
    console.log(`Jupiter ×1000, 50 a (Jahresproben): ${m.min.toFixed(2)}–${m.max.toFixed(2)} AU`);
    expect(m.min).toBeGreaterThan(0.5);
    expect(m.max).toBeLessThan(10);
    const n = run50(1);
    expect(n.min).toBeGreaterThan(4.9);
    expect(n.max).toBeLessThan(5.5);
  }, 60_000);

  it('Sonne ×0: Neptun fliegt (fast) geradlinig, alles bleibt endlich', () => {
    const s = createState(JD_J2000);
    setMassFactor(s, 'sun', 0);
    const i = s.ids.indexOf('neptune');
    const r0 = [0, 1, 2].map((k) => s.r[3 * i + k]), v0 = [0, 1, 2].map((k) => s.v[3 * i + k]);
    run(s, JD_J2000 + 100);
    expect(Array.from(s.r).every(Number.isFinite)).toBe(true);
    // ohne Sonne wirken nur die kleinen Planeten: Abweichung von der Geraden < 1e-3 AU nach 100 d
    for (let k = 0; k < 3; k++) expect(Math.abs(s.r[3 * i + k] - (r0[k] + v0[k] * 100))).toBeLessThan(1e-3);
  });
});

describe('Besucherstern (M8.8)', () => {
  it('Startwerte: 1 M☉, heliozentrisch (−200, 15, 0) AU, v = (+20, 0, 0) km/s relativ zur Sonne', () => {
    const s = createState(JD_J2000);
    const n = s.ids.length;
    addVisitor(s);
    expect(s.ids.length).toBe(n + 1);
    expect(s.ids[n]).toBe(VISITOR_ID);
    expect(s.mu[n]).toBe(MU_SUN);
    expect(massFactorOf(s, VISITOR_ID)).toBe(1);
    const p = heliocentricOf(s, VISITOR_ID);
    const v = heliocentricVelocityOf(s, VISITOR_ID);
    for (let k = 0; k < 3; k++) {
      expect(p[k]).toBeCloseTo(VISITOR_START_AU[k], 12);
      expect((v[k] * AU_KM) / 86400).toBeCloseTo(VISITOR_VELOCITY_KMS[k], 9);
    }
    expect(s.r.length).toBe(3 * (n + 1));
  });

  it('ersetzt statt zu verdoppeln: zweites addVisitor setzt ihn auf den Start zurück', () => {
    const s = createState(JD_J2000);
    const n = s.ids.length;
    addVisitor(s);
    run(s, JD_J2000 + 3650);
    expect(heliocentricOf(s, VISITOR_ID)[0]).toBeGreaterThan(-190);
    addVisitor(s);
    expect(s.ids.filter((id) => id === VISITOR_ID).length).toBe(1);
    expect(s.ids.length).toBe(n + 1);
    expect(s.r.length).toBe(3 * (n + 1));
    expect(heliocentricOf(s, VISITOR_ID)[0]).toBeCloseTo(-200, 12);
  });

  it('removeVisitor stellt die Körperliste wieder her (ohne Besucher: keine Wirkung)', () => {
    const s = createState(JD_J2000);
    const ref = createState(JD_J2000);
    removeVisitor(s);
    addVisitor(s);
    removeVisitor(s);
    expect(s.ids).toEqual(ref.ids);
    expect(Array.from(s.r)).toEqual(Array.from(ref.r));
    expect(Array.from(s.v)).toEqual(Array.from(ref.v));
    expect(s.mu).toEqual(ref.mu);
  });

  it('Impulserhaltung über 60 a: Σμv bleibt (relativ < 1e-12)', () => {
    const s = createState(JD_J2000);
    addVisitor(s);
    const p0 = momentum(s);
    run(s, JD_J2000 + 60 * YEAR);
    const p1 = momentum(s);
    expect(norm([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]) / norm(p0)).toBeLessThan(1e-12);
  }, 60_000);

  it('Energie vor dem Durchgang (30 a, Besucher noch bei > 70 AU): |ΔE/E| < 1e-6', () => {
    const s = createState(JD_J2000);
    addVisitor(s);
    const e0 = energy(s);
    run(s, JD_J2000 + 30 * YEAR);
    expect(Math.abs((energy(s) - e0) / e0)).toBeLessThan(1e-6);
  }, 60_000);

  it('Durchgang: in 60 a kommt er bis < 40 AU an die Sonne (Start 200 AU), vorher nicht', () => {
    const s = createState(JD_J2000);
    addVisitor(s);
    let min = Infinity, minAt30 = Infinity;
    for (let d = 40; d <= 60 * YEAR; d += 40) {
      run(s, JD_J2000 + d);
      const dist = norm(heliocentricOf(s, VISITOR_ID));
      min = Math.min(min, dist);
      if (d <= 30 * YEAR) minAt30 = Math.min(minAt30, dist);
    }
    expect(min).toBeLessThan(40);
    expect(minAt30).toBeGreaterThan(60); // nach 30 a (≈ 127 AU zurückgelegt) ist er noch weit draußen
    console.log(`Besucherstern: min. Abstand ${min.toFixed(2)} AU in 60 a`);
  }, 60_000);
});
