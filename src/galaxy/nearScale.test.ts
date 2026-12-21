import { describe, expect, it } from 'vitest';
import { exoSystems } from '../data/exoplanets';
import { equatorialToGalactic, galacticCartesian } from '../sim/galactic';
import { parsecToLightYears } from '../sim/exoplanet';
import { NEAR_LINEAR_K, nearMarkers, nearPosition, nearRadius, nearRadiusAt, nearRadiusLinear } from './nearScale';

describe('nearRadius', () => {
  it('ADR-Werte', () => {
    expect(nearRadius(4.24)).toBeCloseTo(7.19, 2);
    expect(nearRadius(1000)).toBeCloseTo(30.0, 2);
    expect(nearRadius(0)).toBe(0);
  });
  it('monoton in d', () => {
    let prev = -1;
    for (const d of [0, 1, 4.24, 40.7, 134.5, 1000, 2767]) {
      const r = nearRadius(d);
      expect(r).toBeGreaterThan(prev);
      prev = r;
    }
  });
});

describe('nearPosition', () => {
  it('Richtung bleibt erhalten (Szene = (x, z, −y))', () => {
    for (const [l, b, d] of [[313.9, -1.9, 4.24], [69.7, -56.6, 40.7], [196.8, 37.7, 41], [79.3, 19.3, 2767]] as const) {
      const [sx, sy, sz] = nearPosition(l, b, d);
      const [gx, gy, gz] = galacticCartesian(l, b, 1);
      const r = nearRadius(d);
      expect(Math.hypot(sx, sy, sz)).toBeCloseTo(r, 9);
      expect(sx / r).toBeCloseTo(gx, 9);
      expect(sy / r).toBeCloseTo(gz, 9);
      expect(sz / r).toBeCloseTo(-gy, 9);
    }
  });
  it('galaktisches Zentrum liegt in +x, NGP in +y', () => {
    const [x] = nearPosition(0, 0, 100);
    expect(x).toBeCloseTo(nearRadius(100), 9);
    const [, y] = nearPosition(0, 90, 100);
    expect(y).toBeCloseTo(nearRadius(100), 9);
  });
});

describe('nearMarkers', () => {
  const markers = nearMarkers(exoSystems, '');
  it('Label, Radius und Href für TRAPPIST-1', () => {
    const t = markers.find((m) => m.id === 'trappist-1')!;
    expect(t.label).toBe('TRAPPIST-1 · 40,7 Lj');
    expect(t.href).toBe('index.html?system=trappist-1');
    const s = exoSystems.find((e) => e.id === 'trappist-1')!;
    const { lDeg, bDeg } = equatorialToGalactic(s.raDeg!, s.decDeg!);
    expect(t.position).toEqual(nearPosition(lDeg, bDeg, parsecToLightYears(s.distancePc!)));
  });
  it('Proxima bei r ≈ 7,19, alle Systeme mit Position vertreten', () => {
    const p = markers.find((m) => m.id === 'proxima-cen')!;
    expect(Math.abs(Math.hypot(...p.position) - 7.19)).toBeLessThan(0.01); // ADR: ± 0,01
    expect(markers.length).toBe(exoSystems.filter((e) => e.raDeg != null && e.distancePc != null).length);
  });
  it('quality bleibt im Href', () => {
    expect(nearMarkers(exoSystems, '?quality=low&x=1')[0].href).toContain('quality=low');
  });
});

describe('Maßstabsüberblendung nearRadiusAt', () => {
  const ds = [0, 1, 4.24, 40.7, 134.5, 1000, 2767, 3000];
  it('t = 0 exakt log, t = 1 exakt linear', () => {
    for (const d of ds) {
      expect(nearRadiusAt(d, 0)).toBe(nearRadius(d));
      expect(nearRadiusAt(d, 1)).toBe(nearRadiusLinear(d));
    }
  });
  it('3000 Lj in beiden Maßstäben gleich (34,8)', () => {
    expect(Math.abs(nearRadiusLinear(3000) - nearRadius(3000))).toBeLessThan(1e-12);
    expect(nearRadius(3000)).toBeCloseTo(34.8, 1);
    for (const t of [0, 0.3, 0.5, 1]) expect(Math.abs(nearRadiusAt(3000, t) - nearRadius(3000))).toBeLessThan(1e-12);
    expect(NEAR_LINEAR_K).toBeCloseTo((10 * Math.log10(3001)) / 3000, 15);
  });
  it('monoton in d für t ∈ {0; 0,5; 1}', () => {
    for (const t of [0, 0.5, 1]) {
      let prev = -1;
      for (const d of ds) {
        const r = nearRadiusAt(d, t);
        expect(r).toBeGreaterThan(prev);
        prev = r;
      }
    }
  });
  it('Mitte ist das Mittel beider Maßstäbe', () => {
    expect(Math.abs(nearRadiusAt(40.7, 0.5) - (nearRadius(40.7) + nearRadiusLinear(40.7)) / 2)).toBeLessThan(1e-12);
  });
});
