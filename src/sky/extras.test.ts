import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { galacticToEquatorial } from '../sim/galactic';
import { equatorialToEcliptic } from '../sim/rotation';
import type { Vec3 } from '../sim/kepler';
import { eclipticDirection, eclipticLabelDirection, eclipticSegments, type ExtrasCatalog } from './extras';
import { equatorialDirection } from './stars';

const json = readFileSync(new URL('../../public/data/sky/extras.json', import.meta.url));
const { dsos } = JSON.parse(json.toString('utf8')) as ExtrasCatalog;
const DEG = Math.PI / 180;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const separationDeg = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, dot(a, b))) / DEG;
const at = (name: string): Vec3 => {
  const [ra, dec] = dsos.find((d) => d[3] === name)!;
  return equatorialDirection(ra, dec);
};

describe('extras.json', () => {
  it('sechs Objekte mit deutschen Namen, unter 1 KB gzip', () => {
    expect(dsos.map((d) => d[3])).toEqual([
      'Andromeda-Galaxie',
      'Orionnebel',
      'Plejaden',
      'Praesepe',
      'Doppelsternhaufen im Perseus',
      'Galaktisches Zentrum',
    ]);
    expect(gzipSync(json).length).toBeLessThan(1024);
  });
  it('Objekte an ihrer Katalogposition (< 0,1°)', () => {
    // J2000-Positionen (SIMBAD/NGC), unabhängig vom Build-Katalog notiert; Doppelsternhaufen: Mitte aus h und χ Persei
    const reference: [string, number, number][] = [
      ['Plejaden', 56.75, 24.117],
      ['Praesepe', 130.1, 19.667],
      ['Doppelsternhaufen im Perseus', 35.17, 57.14],
    ];
    for (const [name, ra, dec] of reference) expect(separationDeg(at(name), equatorialDirection(ra, dec)), name).toBeLessThan(0.1);
    const { raDeg, decDeg } = galacticToEquatorial(0, 0);
    expect(separationDeg(at('Galaktisches Zentrum'), equatorialDirection(raDeg, decDeg))).toBeLessThan(0.1);
  });
  it('M31 und M42 an bekannter Stelle (< 0,5°)', () => {
    expect(separationDeg(at('Andromeda-Galaxie'), equatorialDirection(10.68, 41.27))).toBeLessThan(0.5); // 00h43m, +41°16′
    expect(separationDeg(at('Orionnebel'), equatorialDirection(83.82, -5.39))).toBeLessThan(0.5); // 05h35m, −05°23′
  });
});

describe('Ekliptik', () => {
  it('Großkreis: ekliptikale Breite 0, Sommerpunkt bei Dec = +Schiefe, geschlossen', () => {
    for (let lon = 0; lon < 360; lon += 15) expect(Math.abs(equatorialToEcliptic(eclipticDirection(lon))[2])).toBeLessThan(1e-9);
    expect(separationDeg(eclipticDirection(90), equatorialDirection(90, 23.4392911))).toBeLessThan(1e-4);
    const segments = eclipticSegments();
    expect(segments.length).toBe(180 * 6);
    for (let i = 0; i < 3; i++) expect(segments[segments.length - 3 + i]).toBeCloseTo(segments[i], 6);
  });
  const view = eclipticDirection(90);
  it('Label: Punkt nächst der Blickmitte, mit Abstand zu Körpern', () => {
    const up = eclipticDirection(90);
    expect(separationDeg(eclipticLabelDirection(view, up, [], 60)!, view)).toBeLessThan(0.01);
    const moved = eclipticLabelDirection(view, up, [eclipticDirection(90)], 60)!;
    expect(separationDeg(moved, view)).toBeGreaterThanOrEqual(6 - 0.01);
    expect(separationDeg(moved, view)).toBeLessThan(9);
  });
  it('Label hineingezoomt: bleibt neben dem Körper im Bild und folgt dem Blick stufenlos', () => {
    const up = eclipticDirection(90);
    const beside = eclipticLabelDirection(view, up, [view], 5)!;
    expect(separationDeg(beside, view)).toBeLessThan(2);
    const between = eclipticDirection(90.3);
    expect(separationDeg(eclipticLabelDirection(between, up, [], 5)!, between)).toBeLessThan(1e-4);
  });
  it('Label: nie unter dem Horizont, sonst keines', () => {
    const up: Vec3 = [-view[0], -view[1], -view[2]];
    const label = eclipticLabelDirection(view, up, [], 60)!;
    expect(dot(label, up)).toBeGreaterThan(0);
    // Zenit am Pol der Ekliptik (Polarkreis): die Linie liegt ganz am Horizont
    const e = 23.4392911 * DEG;
    expect(eclipticLabelDirection(view, [0, -Math.sin(e), Math.cos(e)], [], 60)).toBeNull();
  });
});
