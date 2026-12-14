import { describe, expect, it } from 'vitest';
import { bodies } from '../data/bodies';
import { heliocentricPositions } from '../sim/system';
import { JD_J2000 } from '../sim/time';
import { asteroidRadiusKm } from '../sim/belt';
import { formatDistance, formatDuration, formatPeriod, formatSig, infoRows, infoTitle } from './infoPanel';

const positions = heliocentricPositions(bodies, JD_J2000);
const byId = (id: string) => bodies.find((b) => b.id === id)!;
const rows = (id: string) => Object.fromEntries(infoRows(byId(id), positions, bodies).map((r) => [r.key, r.value]));
const NB = ' ';

describe('Format', () => {
  it('signifikante Stellen mit Komma und Tausendergruppen', () => {
    expect(formatSig(1.00000261)).toBe('1,00');
    expect(formatSig(365.2564, 5)).toBe('365,26');
    expect(formatSig(23.9345, 4)).toBe('23,93');
    expect(formatSig(384400)).toBe(`384${NB}000`);
    expect(formatSig(0.0549)).toBe('0,0549');
    expect(formatSig(0.99996)).toBe('1,00'); // Übertrag
    expect(formatDuration(4.1665)).toBe('100,0 h');
  });
  it('Entfernung: < 0,01 AU in km', () => {
    expect(formatDistance(0.00257)).toBe(`384${NB}000 km`);
    expect(formatDistance(5.2)).toBe('5,20 AU');
  });
  it('Umlaufzeit in d, ab 2 a in Jahren; Dauer in h, ab 100 h in d', () => {
    expect(formatPeriod(88)).toBe('88,00 d');
    expect(formatPeriod(4332.6)).toBe('11,86 a');
    expect(formatDuration(0.99727)).toBe('23,93 h');
    expect(formatDuration(243.02)).toBe('243,0 d');
  });
});

describe('infoRows', () => {
  it('Erde: Planet, Umlaufzeit 365,3 d, Sterntag 23,93 h, keine Entfernung zur Erde', () => {
    const r = rows('earth');
    expect(r.type).toBe('Planet');
    expect(r.period).toBe('365,3 d'); // 4 signifikante Stellen
    expect(r.day).toBe('23,93 h');
    expect(r.sun).toBe('0,983 AU'); // Perihelnähe zu J2000
    expect(r.earth).toBeUndefined();
    expect(r.a).toBe('1,00 AU');
  });
  it('Mond: „Mond von Erde“, gebunden, Entfernung Sonne über den Elternkörper, Erde in km, a in km', () => {
    const r = rows('moon');
    expect(r.type).toBe('Mond von Erde');
    expect(r.day).toBe('gebunden');
    expect(r.earth).toMatch(/km$/);
    expect(r.a).toMatch(/km$/);
    expect(r.period).toBe('27,32 d');
    const earth = positions.get('earth')!;
    expect(r.sun).toBe(formatDistance(Math.hypot(earth[0], earth[1], earth[2])));
  });
  it('Venus: rückläufig', () => {
    expect(rows('venus').day).toBe('243,0 d, rückläufig');
  });
  it('Sonne: nur Typ und Radius', () => {
    const r = infoRows(byId('sun'), positions, bodies);
    expect(r.map((x) => x.key)).toEqual(['type', 'radius']);
    expect(r[0].value).toBe('Stern');
  });
  it('Jupiter: Umlaufzeit in Jahren', () => {
    expect(rows('jupiter').period).toBe('11,86 a');
  });
  it('Asteroid: „geschätzt“ mit H, Titel mit Nummer und Name, keine Sterntag-Zeile', () => {
    const H = 3.25;
    const body = { ...byId('ceres'), id: 'asteroid-focus', name: 'Vesta', radiusKm: asteroidRadiusKm(H), rotation: { w0: 0, rate: 0 } };
    delete (body as { parent?: string }).parent;
    const pos = new Map(positions);
    pos.set(body.id, [2.2, 0, 0]);
    const info = { num: 4, name: 'Vesta', H };
    const r = Object.fromEntries(infoRows(body, pos, bodies, info).map((x) => [x.key, x.value]));
    expect(r.type).toBe('Asteroid');
    expect(r.radius).toMatch(/^≈ \d+ km \(geschätzt, H 3,25\)$/);
    expect(r.day).toBeUndefined();
    expect(infoTitle(body, info)).toBe('4 Vesta');
    expect(infoTitle(body, { num: 7, name: '', H: 6 })).toBe('7');
  });
});
