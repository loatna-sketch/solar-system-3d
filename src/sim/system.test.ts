import { describe, expect, it } from 'vitest';
import { bodies, type BodyData } from '../data/bodies';
import { heliocentricPosition, type Vec3 } from './kepler';
import { heliocentricPositions } from './system';
import { moonGeocentric } from './moon';
import fixture from './__fixtures__/horizons-moons.json';

const byId = new Map(bodies.map((b) => [b.id, b]));
const moons = bodies.filter((b) => b.parent);
const norm = (v: Vec3) => Math.hypot(...v);
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const angleDeg = (a: Vec3, b: Vec3) => {
  const cos = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (norm(a) * norm(b));
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
};
const sample = ({ x, y, z }: { x: number; y: number; z: number }): Vec3 => [x, y, z];

// Gefittete Mittelelemente (ADR 0003): Richtung < 5° (Erdmond < 3°), Abstand < 5 % gegen Horizons-Positionen relativ zum Elternkörper.
// Ausnahmen laut Regel „bis 2× anheben“ bzw. User-Entscheidung (ADR 0003): Mimas (Resonanz-Term, Rest 11,9°), Hyperion (12,9°, 4,3 %).
const LIMITS: Record<string, { deg: number; rel: number }> = {
  moon: { deg: 3, rel: 0.05 },
  mimas: { deg: 15, rel: 0.05 },
  hyperion: { deg: 15, rel: 0.05 },
};
describe('Monde gegen Horizons (planetozentrisch)', () => {
  const samples = fixture.samples.filter((s) => byId.get(s.id)?.parent);
  it('hat alle Samples (30 Monde × 4 Zeitpunkte + Dysnomia × 2)', () => expect(samples).toHaveLength(30 * 4 + 2));
  it.each(samples)('$id @ JD $jd', (s) => {
    const ref = sample(s);
    const pos = heliocentricPosition(byId.get(s.id)!.orbit!, s.jd);
    const lim = LIMITS[s.id] ?? { deg: 5, rel: 0.05 };
    expect(angleDeg(pos, ref)).toBeLessThan(lim.deg);
    expect(Math.abs(norm(pos) - norm(ref)) / norm(ref)).toBeLessThan(lim.rel);
  });
});

// Systembaryzentrum-Korrektur: Erde und Pluto bleiben so genau wie die bisherigen Bahnen (Erde: Tabelle 1, Pluto: Fit)
describe('Erde und Pluto gegen Horizons 399 / 999', () => {
  const limits = { earth: { deg: 0.25, rel: 0.01 }, pluto: { deg: 1, rel: 0.01 } };
  it.each(fixture.samples.filter((s) => s.id === 'earth' || s.id === 'pluto'))('$id @ JD $jd', (s) => {
    const pos = heliocentricPositions(bodies, s.jd).get(s.id)!;
    const ref = sample(s);
    const lim = limits[s.id as 'earth' | 'pluto'];
    expect(angleDeg(pos, ref)).toBeLessThan(lim.deg);
    expect(Math.abs(norm(pos) - norm(ref)) / norm(ref)).toBeLessThan(lim.rel);
  });
});

// Planetozentrischer Vektor eines Mondes: Erdmond aus der Mondtheorie (M10.5), sonst Kepler-Fit
const relativeVector = (m: BodyData, jd: number): Vec3 => (m.lunarTheory ? moonGeocentric(jd) : heliocentricPosition(m.orbit!, jd));

describe('heliocentricPositions', () => {
  const jd = 2460676.5;
  const pos = heliocentricPositions(bodies, jd);
  const barycenter = (parent: BodyData, moon: BodyData): Vec3 => {
    const r = relativeVector(moon, jd);
    const mu = moon.massRatio!;
    const p = pos.get(parent.id)!;
    return [0, 1, 2].map((i) => (p[i] + mu * (p[i] + r[i])) / (1 + mu)) as Vec3;
  };

  it('liefert für jeden Körper eine endliche Position, die Sonne im Ursprung', () => {
    expect(pos.size).toBe(bodies.length);
    expect(pos.get('sun')).toEqual([0, 0, 0]);
    for (const p of pos.values()) expect(p.every(Number.isFinite)).toBe(true);
  });

  it('Mond = Elternkörper + planetozentrische Bahn', () => {
    for (const m of moons) {
      const rel = sub(pos.get(m.id)!, pos.get(m.parent!)!);
      const expected = relativeVector(m, jd);
      for (let i = 0; i < 3; i++) expect(rel[i]).toBeCloseTo(expected[i], 12);
    }
  });

  it.each(['moon', 'charon'])('%s: Massenmittel von Elternkörper und Mond ist die Baryzentrumsbahn', (id) => {
    const moon = byId.get(id)!;
    const parent = byId.get(moon.parent!)!;
    const bary = heliocentricPosition(parent.orbit!, jd);
    const mine = barycenter(parent, moon);
    for (let i = 0; i < 3; i++) expect(mine[i]).toBeCloseTo(bary[i], 12);
    // Elternkörper liegt tatsächlich versetzt
    expect(norm(sub(pos.get(parent.id)!, bary))).toBeGreaterThan(1e-6);
  });

  it('nur der Erdmond nutzt die Mondtheorie und liegt damit näher an Horizons als die Fit-Ellipse (M10.5)', () => {
    expect(moons.filter((m) => m.lunarTheory).map((m) => m.id)).toEqual(['moon']);
    for (const s of fixture.samples.filter((x) => x.id === 'moon')) {
      const ref = sample(s);
      const p = heliocentricPositions(bodies, s.jd);
      const rel = sub(p.get('moon')!, p.get('earth')!);
      expect(angleDeg(rel, ref)).toBeLessThan(0.01);
      expect(angleDeg(rel, ref)).toBeLessThan(angleDeg(heliocentricPosition(byId.get('moon')!.orbit!, s.jd), ref));
    }
  });

  it('Körper ohne massRatio-Mond bleiben auf ihrer Bahn', () => {
    const jupiter = byId.get('jupiter')!;
    expect(pos.get('jupiter')).toEqual(heliocentricPosition(jupiter.orbit!, jd));
  });
});

describe('heliocentricPositions: Wiederverwendung (M6.2-Review)', () => {
  it('schreibt in die übergebene Map und behält Map und Vektoren', () => {
    const out = new Map<string, Vec3>();
    const first = heliocentricPositions(bodies, 2460676.5, out);
    const earth = first.get('earth')!;
    const moonVec = first.get('moon')!;
    expect(first).toBe(out);
    const expected = heliocentricPositions(bodies, 2460700.5).get('earth')!;
    heliocentricPositions(bodies, 2460700.5, out);
    expect(out.get('earth')).toBe(earth);
    expect(out.get('moon')).toBe(moonVec);
    expect(earth).toEqual(expected);
  });
});
