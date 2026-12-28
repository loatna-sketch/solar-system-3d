import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { galacticToEquatorial } from '../sim/galactic';
import type { Vec3 } from '../sim/kepler';
import { equatorialToHorizon } from '../sim/sky';
import { dateToJd } from '../sim/time';
import {
  equatorialDirection,
  milkyWayMesh,
  planetSizePx,
  starBuffers,
  starColor,
  starOpacity,
  starSizePx,
  type StarCatalog, POLARIS_NAME
} from './stars';

const file = (path: string) => readFileSync(new URL(`../../public/${path}`, import.meta.url));
const json = file('data/sky/stars.json');
const catalog = JSON.parse(json.toString()) as StarCatalog;
const star = (name: string) => {
  const [index] = catalog.names.find(([, n]) => n === name)!;
  const [ra, dec, mag, bv] = catalog.stars.slice(4 * index, 4 * index + 4);
  return { ra, dec, mag, bv };
};
const DEG = Math.PI / 180;
const separation = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) / DEG;

describe('stars.json', () => {
  it('genau ein Katalogname ist der Polarstern', () => {
    expect(catalog.names.filter(([, name]) => name === POLARIS_NAME).length).toBe(1);
  });
  it('5044 Sterne, 49 Namen ≤ 2 mag', () => {
    expect(catalog.stars.length).toBe(5044 * 4);
    expect(catalog.names.length).toBe(49);
    for (const [index] of catalog.names) expect(catalog.stars[4 * index + 2]).toBeLessThanOrEqual(2);
    expect(catalog.stars.every(Number.isFinite)).toBe(true);
  });
  it('Sirius (101,287°; −16,716°) als hellster Stern, < 0,01°', () => {
    const sirius = star('Sirius');
    expect(separation(equatorialDirection(sirius.ra, sirius.dec), equatorialDirection(101.287, -16.716))).toBeLessThan(0.01);
    expect(Math.min(...catalog.stars.filter((_, i) => i % 4 === 2))).toBe(sirius.mag);
  });
  it('Polarstern steht so hoch wie die Breite (± 1°)', () => {
    const polaris = star('Polarstern');
    const v = equatorialDirection(polaris.ra, polaris.dec);
    for (const lat of [48.21, 69.65, 16]) for (const hour of [0, 6, 12, 18]) {
      const up = equatorialToHorizon(dateToJd(new Date(Date.UTC(2026, 11, 27, hour))), { lat, lon: 16.37 })[1];
      expect(Math.abs(Math.asin(up[0] * v[0] + up[1] * v[1] + up[2] * v[2]) / DEG - lat)).toBeLessThan(1);
    }
  });
  it('eingedeutschte Sternnamen', () => {
    const names = catalog.names.map(([, name]) => name);
    expect(names).toEqual(expect.arrayContaining(['Wega', 'Arktur', 'Beteigeuze', 'Prokyon', 'Kapella', 'Atair', 'Kastor', 'Polarstern']));
    expect(names.length).toBe(49);
    for (const english of ['Vega', 'Arcturus', 'Betelgeuse', 'Procyon', 'Capella', 'Altair', 'Castor', 'Polaris']) expect(names).not.toContain(english);
  });
  it('Budget: public/data/sky ≤ 130 KB gzip, Milchstraße ≤ 60 KB', () => {
    const total = ['stars', 'places', 'constellations', 'extras'].reduce((sum, name) => sum + gzipSync(file(`data/sky/${name}.json`)).length, 0);
    expect(total).toBeLessThanOrEqual(130 * 1024);
    expect(file('textures/milky-way-sky.webp').length).toBeLessThanOrEqual(60 * 1024);
  });
});

describe('Darstellung', () => {
  it('Größe max(1,5; 6,5 − 1,1 · m), monoton', () => {
    expect(starSizePx(0)).toBe(6.5);
    expect(starSizePx(6)).toBe(1.5);
    for (let mag = -1.5; mag < 6; mag += 0.1) expect(starSizePx(mag + 0.1)).toBeLessThanOrEqual(starSizePx(mag));
  });
  it('Deckkraft 1 bis 3 mag, dann linear auf 0,5 bei 6 mag', () => {
    expect([-1, 3, 4.5, 6, 7].map(starOpacity)).toEqual([1, 1, 0.75, 0.5, 0.5]);
  });
  it('Farbe aus B−V: Stützstellen exakt, dazwischen linear, außen geklemmt', () => {
    const hex = (bv: number) => '#' + starColor(bv).map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('');
    expect([-1, -0.3, 0, 0.6, 1.2, 1.8, 3].map(hex)).toEqual(['#aabfff', '#aabfff', '#cad7ff', '#fff4ea', '#ffd2a1', '#ffb56c', '#ffb56c']);
    expect(hex(0.3)).toBe('#e4e6f4');
  });
  it('Planeten: m = H + 5 · log10(r · Δ), mindestens 3 px, Sonne und Mond ohne Regel', () => {
    expect(planetSizePx('venus', 1, 1)).toBeCloseTo(starSizePx(-4.4), 12);
    expect(planetSizePx('jupiter', 5.2, 4.5)).toBeCloseTo(starSizePx(-9.4 + 5 * Math.log10(23.4)), 12);
    expect(planetSizePx('neptune', 30, 30)).toBe(3);
    expect(planetSizePx('sun', 0, 1)).toBeUndefined();
    expect(planetSizePx('moon', 1, 0.0026)).toBeUndefined();
  });
  it('Puffer: je Stern Richtung (Einheitsvektor), Farbe, Größe, Deckkraft, mag', () => {
    const b = starBuffers({ stars: [90, 0, 0, 0.6], names: [] });
    expect([...b.position].map((c) => Math.round(c * 1e6))).toEqual([0, 1e6, 0]);
    expect([b.sizePx[0], b.opacity[0], b.color[0], b.mag[0]]).toEqual([6.5, 1, 1, 0]);
  });
});

describe('milkyWayMesh', () => {
  const [columns, rows] = [360, 180];
  const { position, uv, index } = milkyWayMesh(columns, rows);
  it('Sirius aus der Texturformel (< 0,3°)', () => {
    // Schwerpunkt des Sterns in 2k_stars_milky_way.webp (2048 × 1024), Pixelmitten
    const [u, v] = [1779.17 / 2048, 461.16 / 1024];
    const { raDeg, decDeg } = galacticToEquatorial(360 * (0.5 - u), 180 * (v - 0.5));
    const sirius = star('Sirius');
    expect(separation(equatorialDirection(raDeg, decDeg), equatorialDirection(sirius.ra, sirius.dec))).toBeLessThan(0.3);
  });
  it('Netz folgt derselben Formel: uv ↔ Richtung', () => {
    const i = 70 * (columns + 1) + 200;
    const { raDeg, decDeg } = galacticToEquatorial(360 * (0.5 - uv[2 * i]), 180 * (uv[2 * i + 1] - 0.5));
    expect(separation([...position.slice(3 * i, 3 * i + 3)] as Vec3, equatorialDirection(raDeg, decDeg))).toBeLessThan(0.05);
  });
  it('Indizes im Bereich, zwei Dreiecke je Feld', () => {
    expect(index.length).toBe(columns * rows * 6);
    expect(index.reduce((max, i) => Math.max(max, i), 0)).toBe((columns + 1) * (rows + 1) - 1);
  });
});
