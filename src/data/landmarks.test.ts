import { describe, expect, it } from 'vitest';
import { equatorialToGalactic } from '../sim/galactic';
import { parsecToLightYears } from '../sim/exoplanet';
import { fromParallax } from '../sim/parallax';
import { nearLandmarks } from '../galaxy/nearScale';
import { landmarks } from './landmarks';

const byId = (id: string) => landmarks.find((m) => m.id === id)!;
const labels = new Map(nearLandmarks(landmarks).map((m) => [m.id, m.label.replace(/\u00a0|\u202f/g, ' ')]));

describe('landmarks.json', () => {
  it('10 Einträge mit RA/Dec/Entfernung, keine NaN', () => {
    expect(landmarks).toHaveLength(10);
    for (const m of landmarks) {
      for (const v of [m.raDeg, m.decDeg, m.distancePc]) expect(Number.isFinite(v)).toBe(true);
      expect(m.distancePc).toBeGreaterThan(0);
    }
  });
  it('Entfernung und „≈“ passen zur Parallaxe in `source`', () => {
    const stars = landmarks.filter((m) => m.source.includes('Parallaxe '));
    expect(stars).toHaveLength(8);
    for (const m of stars) {
      const [, plx, err] = /Parallaxe ([\d.]+) ± ([\d.]+) mas/.exec(m.source)!;
      const d = fromParallax(Number(plx), Number(err))!;
      expect(Math.abs(m.distancePc / d.distancePc - 1)).toBeLessThan(1e-4);
      expect(m.uncertain).toBe(d.uncertain);
    }
  });
  it('Plejaden 444 Lj ± 1 %, Sirius 8,6 Lj ± 2 %', () => {
    expect(Math.abs(parsecToLightYears(byId('pleiades').distancePc) / 444 - 1)).toBeLessThan(0.01);
    expect(Math.abs(parsecToLightYears(byId('sirius').distancePc) / 8.6 - 1)).toBeLessThan(0.02);
  });
  it('„≈“ genau bei σ_plx/plx > 10 %', () => {
    expect(landmarks.filter((m) => m.uncertain).map((m) => m.id)).toEqual(['betelgeuse', 'antares', 'deneb']);
    expect(labels.get('deneb')).toMatch(/^Deneb · ≈ /);
    expect(labels.get('sirius')).toBe('Sirius · 8,60 Lj');
  });
  // Gegenprobe der von Hand eingetragenen RA/Dec gegen bekannte galaktische Koordinaten
  it.each([
    ['sirius', 227.23, -8.89],
    ['vega', 67.45, 19.24],
    ['arcturus', 15.05, 69.11],
    ['polaris', 123.28, 26.46],
    ['betelgeuse', 199.79, -8.96],
    ['rigel', 209.24, -25.25],
    ['antares', 351.95, 15.06],
    ['deneb', 84.28, 2.0],
    ['pleiades', 166.57, -23.52],
    ['orion-nebula', 209.01, -19.38],
  ])('%s liegt bei l/b der Literatur (± 0,3°)', (id, l, b) => {
    const g = equatorialToGalactic(byId(id).raDeg, byId(id).decDeg);
    expect(Math.abs(g.lDeg - l)).toBeLessThan(0.3);
    expect(Math.abs(g.bDeg - b)).toBeLessThan(0.3);
  });
});
