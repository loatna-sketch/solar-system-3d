import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AU_KM, COMPRESSED, EARTH_RADIUS_KM, REAL, sceneEarthDistance, sceneRadius } from '../scale';
import fixture from './__fixtures__/horizons-satellites.json';
import type { Vec3 } from './kepler';
import {
  orbitNormal, orbitPeriodDays, satelliteOrbit, satellitePosition, turnsPerSecond,
  type ElementSatellite, type Satellite, type SatelliteEntry, type TrackSatellite,
} from './satellites';
import { clampToCoverage, trackCoverage, type SpacecraftTrack } from './spacecraft';

const DIR = new URL('../../public/data/satellites/', import.meta.url);
const read = <T>(file: string) => JSON.parse(readFileSync(new URL(file, DIR), 'utf8')) as T;
const index = read<{ satellites: SatelliteEntry[] }>('index.json');
const sats: Satellite[] = index.satellites.map((s) => (s.source === 'track' ? { ...s, track: read<SpacecraftTrack>(`${s.id}.json`) } : s));
const tracks = sats.filter((s): s is TrackSatellite => s.source === 'track');
const orbiters = sats.filter((s): s is ElementSatellite => s.source === 'elements');
const sat = (id: string) => sats.find((s) => s.id === id)!;
const norm = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
const jdOfDate = (iso: string) => Date.parse(iso) / 86_400_000 + 2440587.5;

describe('Dateien', () => {
  it('index.json: drei L2-Spuren (Abdeckung = Spur, ein geozentrischer Abschnitt), ISS und Hubble als Elemente', () => {
    expect(index.satellites.map((s) => [s.id, s.name, s.kind, s.source])).toEqual([
      ['jwst', 'James Webb (JWST)', 'telescope', 'track'],
      ['euclid', 'Euclid', 'telescope', 'track'],
      ['gaia', 'Gaia', 'telescope', 'track'],
      ['iss', 'ISS', 'station', 'elements'],
      ['hubble', 'Hubble', 'telescope', 'elements'],
    ]);
    for (const s of tracks) {
      expect(trackCoverage(s.track)).toEqual([s.startJd, s.endJd]);
      expect(s.track.sections.map((x) => x.frame)).toEqual(['earth']);
      const [sec] = s.track.sections;
      expect(sec.r).toHaveLength(3 * sec.t.length);
      expect(sec.v).toHaveLength(3 * sec.t.length);
    }
  });
  it('jede Datei ≤ 60 KB', () => {
    for (const f of readdirSync(DIR)) expect(statSync(new URL(f, DIR)).size, f).toBeLessThanOrEqual(60 * 1024);
  });
  it('Gaia endet mit der Abschaltung am 2025-03-27; eine Auswahl heute springt auf den 26.03.', () => {
    const gaia = sat('gaia') as TrackSatellite;
    expect(gaia.endJd).toBe(jdOfDate('2025-03-27'));
    expect(clampToCoverage([gaia.startJd, gaia.endJd], jdOfDate('2026-12-24'))).toBe(jdOfDate('2025-03-26'));
  });
});

describe('satellitePosition', () => {
  it('trifft Horizons auf < 4e-3 · d (12 Zeitpunkte je Spur neben dem Raster)', () => {
    for (const s of tracks) {
      const samples = fixture.samples.filter((x) => x.id === s.id);
      expect(samples).toHaveLength(12);
      for (const x of samples) {
        const p = satellitePosition(s, x.jd)!;
        const err = Math.hypot(p[0] - x.r[0], p[1] - x.r[1], p[2] - x.r[2]) / norm(x.r as Vec3);
        expect(err, `${s.id} ${x.jd}`).toBeLessThan(4e-3);
      }
    }
  });
  it('ist außerhalb der Abdeckung null', () => {
    for (const s of sats) {
      expect(satellitePosition(s, s.startJd)).not.toBeNull();
      expect(satellitePosition(s, s.endJd)).not.toBeNull();
      expect(satellitePosition(s, s.startJd - 1e-3)).toBeNull();
      expect(satellitePosition(s, s.endJd + 1e-3)).toBeNull();
    }
  });
  it('L2 liegt komprimiert bei 9,3–10,0 Erdradien der Szene (nach 100 d Anflug, Gaia bis zur Abschaltung)', () => {
    const r = sceneRadius(6371, COMPRESSED);
    for (const s of tracks) {
      let min = Infinity;
      let max = 0;
      for (let jd = s.startJd + 100; jd <= s.endJd; jd += 1) {
        const k = sceneEarthDistance(norm(satellitePosition(s, jd)!), COMPRESSED) / r;
        min = Math.min(min, k);
        max = Math.max(max, k);
      }
      expect(min, s.id).toBeGreaterThanOrEqual(9.3);
      expect(max, s.id).toBeLessThanOrEqual(10);
    }
  });
});

describe('Erdorbiter (mittlere Elemente, M14.4)', () => {
  const angleDeg = (a: Vec3, b: Vec3) => (Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / norm(a) / norm(b))) * 180) / Math.PI;

  it('Bahnnormale < 10° und a ± 1 % gegen Horizons im Fit-Zeitraum', () => {
    for (const s of orbiters) {
      const truth = fixture.orbits.filter((x) => x.id === s.id);
      expect(truth).toHaveLength(6);
      for (const x of truth) {
        const n = orbitNormal(s, x.jd);
        expect(norm(n)).toBeCloseTo(1, 12);
        expect(angleDeg(n, x.normal as Vec3), `${s.id} ${x.jd}`).toBeLessThan(10);
        expect(Math.abs(s.elements.a[0] / x.a - 1), `${s.id} a`).toBeLessThan(0.01);
      }
    }
  });

  it('Phase: kurz nach der Anschlusszeile < 10° neben Horizons', () => {
    expect(fixture.phases.map((x) => x.id)).toEqual(['iss', 'hubble']);
    for (const x of fixture.phases) {
      const s = sat(x.id) as ElementSatellite;
      expect(angleDeg(satellitePosition(s, x.jd)!, x.r as Vec3), x.id).toBeLessThan(10);
    }
  });

  it('Ort liegt auf dem Ring, senkrecht zur Bahnnormale; Umlaufzeit ≈ 93–95 min', () => {
    for (const s of orbiters) {
      const jd = s.startJd + 9000.3;
      const p = satellitePosition(s, jd)!;
      const n = orbitNormal(s, jd);
      expect(Math.abs(p[0] * n[0] + p[1] * n[1] + p[2] * n[2]) / norm(p)).toBeLessThan(1e-9);
      expect(norm(p) / s.elements.a[0]).toBeCloseTo(1, 9);
      for (const q of satelliteOrbit(s, jd)) expect(norm(q) / norm(p)).toBeCloseTo(1, 9);
      expect(orbitPeriodDays(s) * 24 * 60).toBeGreaterThan(90);
      expect(orbitPeriodDays(s) * 24 * 60).toBeLessThan(98);
    }
  });

  it('in beiden Maßstäben über der Erdkugel', () => {
    for (const cfg of [COMPRESSED, REAL]) {
      for (const s of orbiters) {
        expect(s.elements.a[0] * AU_KM).toBeGreaterThan(EARTH_RADIUS_KM);
        for (const q of satelliteOrbit(s, s.startJd + 100)) {
          expect(sceneEarthDistance(norm(q), cfg)).toBeGreaterThan(sceneRadius(EARTH_RADIUS_KM, cfg));
        }
      }
    }
  });

  it('turnsPerSecond: Pause 0, Richtung egal', () => {
    expect(turnsPerSecond(0.5, 0)).toBe(0);
    expect(turnsPerSecond(0.5, -1)).toBe(2);
  });
});
