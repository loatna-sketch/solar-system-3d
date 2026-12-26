import { describe, expect, it } from 'vitest';
import craftIndex from '../../public/data/spacecraft/index.json';
import satelliteIndex from '../../public/data/satellites/index.json';
import { AU_KM, EARTH_RADIUS_KM } from '../scale';
import { orbitPeriodDays, type ElementSatellite } from '../sim/satellites';
import { C_KM_S } from '../sim/spacecraft';
import { bodies, comets } from './bodies';
import { factFor, facts, factTextFor } from './facts';

const ids = [...bodies, ...comets, ...craftIndex.spacecraft, ...satelliteIndex.satellites].map((o) => o.id);
const body = (id: string) => bodies.find((b) => b.id === id)!;
/** Umlaufzeit um Sonne bzw. Elternkörper (Tage) */
const year = (id: string) => (360 / body(id).orbit!.L[1]) * 36525;
/** Sterntag (Tage) */
const spin = (id: string) => 360 / Math.abs(body(id).rotation.rate);
const sat = (id: string) => satelliteIndex.satellites.find((s) => s.id === id) as unknown as ElementSatellite;

describe('facts.json (M15.3)', () => {
  it('jede ID existiert, keine Duplikate', () => {
    for (const f of facts) expect(ids, f.id).toContain(f.id);
    expect(new Set(facts.map((f) => f.id)).size).toBe(facts.length);
    expect(new Set(facts.map((f) => f.de)).size).toBe(facts.length);
  });

  it('Quelle als URL, Text ≤ 220 Zeichen', () => {
    for (const f of facts) {
      expect(f.source, f.id).toMatch(/^https:\/\/(science\.nasa\.gov|en\.wikipedia\.org|www\.cosmos\.esa\.int)\//);
      expect(f.de.length, f.id).toBeLessThanOrEqual(220);
    }
  });

  it('Umfang laut Karte: Sonne, Planeten, Zwergplaneten, Kometen, Sonden, Satelliten vollständig, große Monde', () => {
    const required = [
      ...bodies.filter((b) => b.type !== 'moon').map((b) => b.id),
      ...[...comets, ...craftIndex.spacecraft, ...satelliteIndex.satellites].map((o) => o.id),
      ...['moon', 'io', 'europa', 'ganymede', 'callisto', 'titan', 'enceladus', 'iapetus', 'mimas', 'miranda', 'triton', 'charon'],
    ];
    for (const id of required) expect(factFor(id), id).toBeDefined();
  });

  it('Panel-IDs: Präfix sat:/craft:, kein Text in Sandbox und beim Asteroiden', () => {
    expect(factTextFor('earth')).toBe(factFor('earth')!.de);
    expect(factTextFor('sat:iss')).toBe(factFor('iss')!.de);
    expect(factTextFor('craft:juno')).toBe(factFor('juno')!.de);
    for (const id of [null, 'sandbox:earth', 'asteroid:4', 'phobos']) expect(factTextFor(id)).toBeUndefined();
  });

  it('Zahlen passen zu den Daten im Repo', () => {
    // Merkur: Sonnentag = 1 / (1/Sterntag − 1/Jahr)
    expect(1 / (1 / spin('mercury') - 1 / year('mercury'))).toBeCloseTo(176, 0);
    expect(1 / (1 / spin('mercury') - 1 / year('mercury')) / year('mercury')).toBeCloseTo(2, 2);
    expect(spin('venus')).toBeGreaterThan(year('venus'));
    expect(Math.round(spin('venus'))).toBe(243);
    expect(Math.round(year('venus'))).toBe(225);
    const planets = bodies.filter((b) => b.type === 'planet');
    expect(Math.min(...planets.map((p) => spin(p.id)))).toBe(spin('jupiter'));
    expect(Math.max(...planets.map((p) => p.radiusKm))).toBe(body('jupiter').radiusKm);
    expect(spin('jupiter') * 24).toBeCloseTo(9.9, 1);
    const lightHours = (body('neptune').orbit!.a[0] * AU_KM) / C_KM_S / 3600;
    expect(lightHours).toBeGreaterThan(4);
    expect(lightHours).toBeLessThan(4.3);
    expect(spin('ceres') * 24).toBeCloseTo(9, 0);
    expect(spin('haumea') * 24).toBeCloseTo(4, 0);
    expect(body('ganymede').radiusKm).toBeGreaterThan(body('mercury').radiusKm);
    const moonKm = body('moon').orbit!.a[0] * AU_KM;
    expect(moonKm / (2 * EARTH_RADIUS_KM)).toBeCloseTo(30, 0);
    expect(spin('charon')).toBeCloseTo(spin('pluto'), 4);
    expect(year('charon')).toBeCloseTo(spin('pluto'), 3);
    expect(1 / orbitPeriodDays(sat('iss'))).toBeCloseTo(15.5, 1);
    expect(Math.abs(orbitPeriodDays(sat('chandra')) * 24 - 64)).toBeLessThan(1);
    const chandra = sat('chandra').elements;
    expect((chandra.a[0] * AU_KM * (1 + chandra.e[0])) / moonKm).toBeCloseTo(1 / 3, 1);
    expect(year('moon') / orbitPeriodDays(sat('tess'))).toBeCloseTo(2, 1);
  });
});
