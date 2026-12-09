import { describe, expect, it } from 'vitest';
import { bodies } from '../data/bodies';
import { REAL, sceneRadius, toScene } from '../scale';
import { heliocentricPosition, orbitPoints, type Vec3 } from '../sim/kepler';
import { anchorPoints, needsReanchor, ORBIT_SEGMENTS, orbitRebuildDays } from './orbitAnchor';

const JD = 2451545.0;
const planet = (id: string) => bodies.find((b) => b.id === id)!;
const realPoints = (id: string, segments = ORBIT_SEGMENTS) =>
  orbitPoints(planet(id).orbit!, JD, segments).map((p) => toScene(p, REAL));

describe('anchorPoints', () => {
  it('subtrahiert den Anker und liefert float32', () => {
    const out = anchorPoints([[1, 2, 3], [4, 5, 6]], [1, 1, 1]);
    expect(out).toBeInstanceOf(Float32Array);
    expect(Array.from(out)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('verwendet `out` bei passender Länge wieder', () => {
    const out = new Float32Array(3);
    expect(anchorPoints([[1, 2, 3]], [0, 0, 0], out)).toBe(out);
  });

  it('Neptun real: float32-Fehler nahe dem Anker < 1e-3 R (heliozentrisch ohne Anker: > 1e-3 R)', () => {
    const R = sceneRadius(planet('neptune').radiusKm, REAL);
    const pts = realPoints('neptune');
    const planetPos = toScene(heliocentricPosition(planet('neptune').orbit!, JD), REAL);
    const f32 = (v: number) => Math.fround(v);
    // Vertices im Umkreis von 1000 R um Neptun (Anker = Neptun)
    const near = pts.filter((p) => Math.hypot(p[0] - planetPos[0], p[1] - planetPos[1], p[2] - planetPos[2]) < 1000 * R);
    expect(near.length).toBeGreaterThan(0);
    const out = anchorPoints(near, planetPos);
    let maxAnchored = 0;
    let maxNaive = 0;
    near.forEach((p, i) => {
      for (let k = 0; k < 3; k++) {
        maxAnchored = Math.max(maxAnchored, Math.abs(out[3 * i + k] - (p[k] - planetPos[k])));
        maxNaive = Math.max(maxNaive, Math.abs(f32(p[k]) - p[k]));
      }
    });
    expect(maxAnchored / R).toBeLessThan(1e-3);
    expect(maxNaive / R).toBeGreaterThan(1e-3); // ohne Anker sichtbar falsch (ADR 0002)
  });

  it('REAL: maximale Sagitta der 4096-Segmente-Polylinie < 0,1 R für alle Planeten', () => {
    for (const body of bodies.filter((b) => b.type === 'planet')) {
      const R = sceneRadius(body.radiusKm, REAL);
      const pts = realPoints(body.id);
      const fine = realPoints(body.id, 2 * ORBIT_SEGMENTS); // Zwischenpunkte der Kurve
      let maxSag = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        // Kurvenpunkt in der Mitte des Eccentric-Anomaly-Intervalls gegen die Sehne
        const mid = fine[2 * i + 1];
        const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const am = [mid[0] - a[0], mid[1] - a[1], mid[2] - a[2]];
        const t = Math.min(1, Math.max(0, (am[0] * ab[0] + am[1] * ab[1] + am[2] * ab[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2)));
        const d = Math.hypot(am[0] - t * ab[0], am[1] - t * ab[1], am[2] - t * ab[2]);
        maxSag = Math.max(maxSag, d);
      }
      expect(maxSag / R, body.id).toBeLessThan(0.1);
    }
  });
});

describe('needsReanchor', () => {
  const anchor: Vec3 = [1, 2, 3];
  it('nein innerhalb von 1000 R, ja darüber', () => {
    expect(needsReanchor(anchor, [1, 2, 3.0009], 1e-6)).toBe(false);
    expect(needsReanchor(anchor, [1, 2, 3.0011], 1e-6)).toBe(true);
  });
});

describe('orbitRebuildDays', () => {
  it('liegt in [1 Tag, 1 Jahr]; Zwergplaneten (kleiner Radius, große Raten) bauen öfter neu als Neptun', () => {
    for (const b of bodies.filter((b) => b.orbit && !b.parent)) {
      const days = orbitRebuildDays(b.orbit!, b.radiusKm);
      expect(days, b.id).toBeGreaterThanOrEqual(1);
      expect(days, b.id).toBeLessThanOrEqual(365.25);
    }
    expect(orbitRebuildDays(planet('neptune').orbit!, planet('neptune').radiusKm)).toBe(365.25);
    expect(orbitRebuildDays(planet('ceres').orbit!, planet('ceres').radiusKm)).toBeLessThan(10);
  });
});
