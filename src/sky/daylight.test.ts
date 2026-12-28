import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { daylightAt, skyColorAt, starVisibility } from './daylight';
import { FAINTEST_MAG, planetMagnitude, visualMagnitude, type StarCatalog } from './stars';

const hex = (c: readonly number[]) => '#' + c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
const TABLE = [
  [10, '#3d7cc9', '#a9cdee', -4.5],
  [0, '#2b4a7a', '#f0a868', -4.5],
  [-6, '#10203f', '#6b4a55', 1],
  [-12, '#060c1c', '#141c33', 4],
  [-18, '#02040a', '#05070d', 6.5],
] as const;
const altitudes = Array.from({ length: 18001 }, (_, i) => -90 + i * 0.01);
const values = (h: number) => {
  const d = daylightAt(h);
  return [...d.zenith, ...d.horizon, d.limitMag / 10, d.nightSky];
};

describe('daylightAt', () => {
  it('Stützstellen aus ADR 0013 exakt, außerhalb geklemmt', () => {
    for (const [h, zenith, horizon, mag] of TABLE) {
      const d = daylightAt(h);
      expect([hex(d.zenith), hex(d.horizon), d.limitMag]).toEqual([zenith, horizon, mag]);
    }
    expect(daylightAt(60)).toEqual(daylightAt(10));
    expect(daylightAt(-60)).toEqual(daylightAt(-18));
  });
  it('dazwischen linear', () => {
    expect(daylightAt(-3).limitMag).toBeCloseTo(-1.75, 12);
    expect(daylightAt(-9).limitMag).toBeCloseTo(2.5, 12);
    expect(daylightAt(5).zenith[2]).toBeCloseTo((0xc9 + 0x7a) / 2 / 255, 12);
  });
  it('stetig: je 0,01° Sonnenhöhe Sprünge < 0,002', () => {
    for (let i = 1; i < altitudes.length; i++) {
      const [a, b] = [values(altitudes[i - 1]), values(altitudes[i])];
      expect(Math.max(...a.map((v, k) => Math.abs(v - b[k])))).toBeLessThan(0.002);
    }
  });
  it('Grenzhelligkeit und Nachthimmel monoton: je tiefer die Sonne, desto mehr', () => {
    for (let i = 1; i < altitudes.length; i++) {
      const [low, high] = [daylightAt(altitudes[i - 1]), daylightAt(altitudes[i])];
      expect(low.limitMag).toBeGreaterThanOrEqual(high.limitMag);
      expect(low.nightSky).toBeGreaterThanOrEqual(high.nightSky);
    }
  });
  it('Sternbilder und Milchstraße erscheinen von −12° bis −18°', () => {
    expect([0, -12, -15, -18, -30].map((h) => daylightAt(h).nightSky)).toEqual([0, 0, 0.5, 1, 1]);
  });
  it('mittags kein Stern (Katalog), nachts alle voll', () => {
    const catalog = JSON.parse(readFileSync(new URL('../../public/data/sky/stars.json', import.meta.url)).toString()) as StarCatalog;
    const mags = catalog.stars.filter((_, i) => i % 4 === 2);
    expect(Math.max(...mags.map((m) => starVisibility(m, daylightAt(20).limitMag)))).toBe(0);
    expect(Math.min(...mags.map((m) => starVisibility(m, daylightAt(-30).limitMag)))).toBe(1);
  });
  it('aus = Nachtwerte, bei jeder Sonnenhöhe', () => {
    for (const h of [60, 0, -9]) expect(daylightAt(h, false)).toEqual(daylightAt(-18));
  });
});

describe('skyColorAt', () => {
  it('Horizont unten, Zenit oben', () => {
    const d = daylightAt(0);
    expect([hex(skyColorAt(d, 0)), hex(skyColorAt(d, 90))]).toEqual(['#f0a868', '#2b4a7a']);
  });
});

describe('Grenzhelligkeit', () => {
  it('voll bis zur Grenze, 1 mag Übergang', () => {
    expect([0, 1, 1.5, 2, 3].map((m) => starVisibility(m, 1))).toEqual([1, 1, 0.5, 0, 0]);
  });
  it('Phase: Venus und Merkur nahe der unteren Konjunktion nicht überhell', () => {
    const venus = visualMagnitude('venus', 0.723, 0.28, 1)!; // i = 180°
    expect(venus).toBeGreaterThan(-4.5);
    expect(starVisibility(visualMagnitude('mercury', 0.31, 0.69, 1)!, daylightAt(20).limitMag)).toBe(0);
    expect(visualMagnitude('venus', 0.723, 1.723, 1)!).toBeCloseTo(planetMagnitude('venus', 0.723, 1.723)!, 6); // voll: i = 0°
    expect(visualMagnitude('jupiter', 5.2, 4.2, 1)).toBe(planetMagnitude('jupiter', 5.2, 4.2));
  });
  it('nachts bleiben alle Planeten sichtbar (auch Neptun, 7,9 mag)', () => {
    const mag = planetMagnitude('neptune', 30, 30)!;
    expect(mag).toBeGreaterThan(7.5);
    expect(starVisibility(Math.min(mag, FAINTEST_MAG), daylightAt(-30).limitMag)).toBe(1);
    expect(planetMagnitude('sun', 0, 1)).toBeUndefined();
    expect(planetMagnitude('moon', 1, 0.0026)).toBeUndefined();
  });
});
