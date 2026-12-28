import { describe, expect, it } from 'vitest';
import { bodies } from '../data/bodies';
import type { Vec3 } from './kepler';
import { equatorialToEcliptic } from './rotation';
import { angularDiameterDeg, equatorialToHorizon, horizontalOf, nutation, refractionDeg, type Site } from './sky';
import { heliocentricPositions } from './system';
import { JD_J2000 } from './time';
import fixture from './__fixtures__/horizons-sky.json';

const DEG = Math.PI / 180;
const direction = (azDeg: number, altDeg: number): Vec3 => [
  Math.cos(altDeg * DEG) * Math.sin(azDeg * DEG),
  Math.cos(altDeg * DEG) * Math.cos(azDeg * DEG),
  Math.sin(altDeg * DEG),
];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Winkelabstand in Grad, auch für kleine Winkel stabil */
const separation = (a: Vec3, b: Vec3) => (2 * Math.asin(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2)) / DEG;

const sites = fixture.sites as Record<string, Site>;
// ADR 0013: Testgrenzen
const LIMITS: Record<string, number> = { jupiter: 0.15, saturn: 0.2 };

describe('horizontalOf gegen Horizons (AIRLESS)', () => {
  it('hat alle 162 Werte', () => expect(fixture.samples).toHaveLength(3 * 9 * 6));
  it.each(fixture.samples)('$id $site @ JD $jd', ({ id, site, jd, az, alt }) => {
    const pos = heliocentricPositions(bodies, jd);
    const earth = pos.get('earth')!;
    const body = pos.get(id)!;
    const h = horizontalOf([body[0] - earth[0], body[1] - earth[1], body[2] - earth[2]], jd, sites[site]);
    expect(separation(direction(h.azimuthDeg, h.altitudeDeg), direction(az, alt))).toBeLessThan(LIMITS[id] ?? 0.03);
  });
});

describe('equatorialToHorizon', () => {
  const jds = [2433282.6, JD_J2000, 2469807.6];
  const all = Object.values(sites);

  it('ist orthonormal mit Determinante +1', () => {
    for (const jd of jds) {
      for (const site of all) {
        const m = equatorialToHorizon(jd, site);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(Math.abs(dot(m[i], m[j]) - (i === j ? 1 : 0))).toBeLessThan(1e-9);
        const [a, b, c] = m;
        const det = dot(a, [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]]);
        expect(Math.abs(det - 1)).toBeLessThan(1e-9);
      }
    }
  });

  // Sterne laufen über die Matrix, Körper über horizontalOf: beide müssen dieselbe Kette sein
  it('passt außerhalb von J2000 zu horizontalOf', () => {
    const directions: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-0.48, 0.6, -0.64]];
    for (const jd of jds) {
      for (const site of all) {
        const m = equatorialToHorizon(jd, site);
        for (const v of directions) {
          const [east, up, south] = [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
          // so weit weg, dass die Parallaxe verschwindet
          const far = equatorialToEcliptic(v).map((c) => c * 1e9) as Vec3;
          const h = horizontalOf(far, jd, site);
          const expected: Vec3 = [east, -south, up];
          expect(separation(direction(h.azimuthDeg, h.altitudeDeg), expected)).toBeLessThan(1e-6);
        }
      }
    }
  });

  it('legt den wahren Himmelspol auf Höhe = Breite im Norden', () => {
    // Zu J2000 ohne Präzession: Die dritte Zeile der Nutation ist der wahre Pol in J2000-Koordinaten
    const pole = nutation(JD_J2000)[2];
    for (const site of [...all, { lat: 48.21, lon: 16.37 }]) {
      const m = equatorialToHorizon(JD_J2000, site);
      const [east, up, south] = [dot(m[0], pole), dot(m[1], pole), dot(m[2], pole)];
      expect(Math.abs(Math.asin(up) / DEG - site.lat)).toBeLessThan(1e-6);
      expect(Math.abs(Math.atan2(east, -south) / DEG)).toBeLessThan(1e-6);
    }
  });
});

describe('refractionDeg', () => {
  it('hebt −34′ auf den Horizont (± 2′)', () => expect(Math.abs(-34 / 60 + refractionDeg(-34 / 60))).toBeLessThan(2 / 60));
  it('verschwindet im Zenit', () => expect(Math.abs(refractionDeg(90))).toBeLessThan(0.1 / 60));
  it('bleibt unter −1° konstant', () => expect(refractionDeg(-30)).toBe(refractionDeg(-1)));
});

describe('angularDiameterDeg', () => {
  it('Sonne aus 1 AU ≈ 0,533°', () => expect(angularDiameterDeg(695700, 1)).toBeCloseTo(0.5329, 3));
  it('Kugel im Abstand 2 R ist 60° groß', () => expect(angularDiameterDeg(149597870.7, 2)).toBeCloseTo(60, 9));
});
