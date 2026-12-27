import { describe, expect, it } from 'vitest';
import { exoSystems } from '../data/exoplanets';
import { R0_PC, equatorialToGalactic, galacticToEquatorial, galactocentric, galacticCartesian, skyTextureAxes } from './galactic';
import type { Vec3 } from './kepler';

/** Archivspalten glon/glat (NASA Exoplanet Archive, ps, default_flag=1), ADR 0008 */
const ARCHIVE: Record<string, [number, number]> = {
  'proxima-cen': [313.92595, -1.91805],
  'trappist-1': [69.71519, -56.64891],
  '55-cnc': [196.79526, 37.69663],
  'hr-8799': [92.7646, -35.57552],
  'kepler-90': [79.26947, 19.25567],
};
const angDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

describe('equatorialToGalactic', () => {
  it('NGP (192,85948°, 27,12825°) → b = 90° (Definitionswert gerundet, < 1e-4°)', () => {
    expect(Math.abs(equatorialToGalactic(192.85948, 27.12825).bDeg - 90)).toBeLessThan(1e-4);
  });
  it('NGP aus der Matrixzeile: b = 90° < 1e-9°', () => {
    const r = [-0.8676661490190047, -0.1980763734312015, 0.4559837761750669];
    const ra = (Math.atan2(r[1], r[0]) * 180) / Math.PI;
    const dec = (Math.asin(r[2]) * 180) / Math.PI;
    expect(Math.abs(equatorialToGalactic(ra, dec).bDeg - 90)).toBeLessThan(1e-9);
  });
  it('GC → (0°, 0°)', () => {
    const { lDeg, bDeg } = equatorialToGalactic(266.40499, -28.93617);
    expect(angDiff(lDeg, 0)).toBeLessThan(1e-4);
    expect(Math.abs(bDeg)).toBeLessThan(1e-4);
  });
  it('NCP → (122,93192°, 27,12825°)', () => {
    const { lDeg, bDeg } = equatorialToGalactic(0, 90);
    expect(angDiff(lDeg, 122.93192)).toBeLessThan(1e-4);
    expect(Math.abs(bDeg - 27.12825)).toBeLessThan(1e-4);
  });
  it('l liegt in [0°, 360°)', () => {
    for (let ra = 0; ra < 360; ra += 7) for (const dec of [-80, -20, 0, 35, 85]) {
      const { lDeg } = equatorialToGalactic(ra, dec);
      expect(lDeg).toBeGreaterThanOrEqual(0);
      expect(lDeg).toBeLessThan(360);
    }
  });
});

describe('galacticToEquatorial', () => {
  it('kehrt equatorialToGalactic um (< 1e-9°)', () => {
    for (let ra = 0.5; ra < 360; ra += 13) for (const dec of [-89, -45, -3, 0, 27, 66, 89]) {
      const { lDeg, bDeg } = equatorialToGalactic(ra, dec);
      const back = galacticToEquatorial(lDeg, bDeg);
      expect(angDiff(back.raDeg, ra) * Math.cos((dec * Math.PI) / 180)).toBeLessThan(1e-9);
      expect(Math.abs(back.decDeg - dec)).toBeLessThan(1e-9);
    }
  });
});

describe('galacticCartesian / galactocentric', () => {
  it('Achsen: x → GC, y → l = 90°, z → NGP', () => {
    const near = (v: number[], e: number[]) => v.forEach((c, i) => expect(c).toBeCloseTo(e[i], 12));
    near(galacticCartesian(0, 0, 1), [1, 0, 0]);
    near(galacticCartesian(90, 0, 1), [0, 1, 0]);
    near(galacticCartesian(0, 90, 1), [0, 0, 1]);
  });
  it('|v| = d (rel. < 1e-12)', () => {
    for (const [l, b, d] of [[10, 20, 1.3], [300, -60, 848.254], [180, 0, 12.47]] as const)
      expect(Math.abs(Math.hypot(...galacticCartesian(l, b, d)) / d - 1)).toBeLessThan(1e-12);
  });
  it('Sonne galaktozentrisch: |v| = R0 = 8122 pc', () => {
    expect(R0_PC).toBe(8122);
    expect(Math.abs(Math.hypot(...galactocentric([0, 0, 0])) / R0_PC - 1)).toBeLessThan(1e-12);
    expect(galactocentric([0, 0, 0])).toEqual([-R0_PC, 0, 0]);
    expect(Math.hypot(...galactocentric(galacticCartesian(0, 0, R0_PC)))).toBeLessThan(1e-9);
  });
});

describe('skyTextureAxes', () => {
  const [gc, ngp, third] = skyTextureAxes();
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const deg = Math.PI / 180;
  const ecl = (lonDeg: number, latDeg: number): Vec3 => galacticCartesian(lonDeg, latDeg, 1);
  const separation = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, dot(a, b))) / deg;

  it('orthonormal, Determinante +1 (Drehung, keine Spiegelung)', () => {
    const axes = [gc, ngp, third];
    axes.forEach((a, i) => axes.forEach((b, j) => expect(dot(a, b)).toBeCloseTo(i === j ? 1 : 0, 9)));
    const det = dot(gc, [
      ngp[1] * third[2] - ngp[2] * third[1],
      ngp[2] * third[0] - ngp[0] * third[2],
      ngp[0] * third[1] - ngp[1] * third[0],
    ]);
    expect(det).toBeCloseTo(1, 9);
  });
  it('galaktisches Zentrum: ekliptikal λ = 266,840°, β = −5,536° (< 0,01°)', () => {
    expect(separation(gc, ecl(266.84, -5.536))).toBeLessThan(0.01);
  });
  it('galaktischer Nordpol: ekliptikal λ = 180,023°, β = 29,811° (< 0,01°)', () => {
    expect(separation(ngp, ecl(180.023, 29.811))).toBeLessThan(0.01);
  });
  it('galaktische Ebene ist 60,2° ± 0,1° zur Ekliptik geneigt', () => {
    expect(Math.abs(separation(ngp, [0, 0, 1]) - 60.2)).toBeLessThan(0.1);
  });
});

describe('Systeme in exoplanets.json', () => {
  for (const s of exoSystems) {
    it(`${s.id}: RA/Dec vorhanden, l/b gegen Archiv < 1e-4°, Abstand = distancePc`, () => {
      expect(s.raDeg).toBeTypeOf('number');
      expect(s.decDeg).toBeTypeOf('number');
      const { lDeg, bDeg } = equatorialToGalactic(s.raDeg!, s.decDeg!);
      expect(ARCHIVE[s.id], `${s.id}: Archivwerte fehlen im Test`).toBeDefined();
      const [l, b] = ARCHIVE[s.id];
      expect(angDiff(lDeg, l)).toBeLessThan(1e-4);
      expect(Math.abs(bDeg - b)).toBeLessThan(1e-4);
      const v = galacticCartesian(lDeg, bDeg, s.distancePc!);
      expect(Math.abs(Math.hypot(...v) / s.distancePc! - 1)).toBeLessThan(1e-12);
    });
  }
  it('alle fünf Wirte der Archivtabelle sind abgedeckt', () => {
    expect(exoSystems.map((s) => s.id).sort()).toEqual(Object.keys(ARCHIVE).sort());
  });
});
