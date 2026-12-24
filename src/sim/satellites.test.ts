import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COMPRESSED, sceneEarthDistance, sceneRadius } from '../scale';
import fixture from './__fixtures__/horizons-satellites.json';
import type { Vec3 } from './kepler';
import { satellitePosition, type Satellite, type SatelliteEntry } from './satellites';
import { clampToCoverage, trackCoverage, type SpacecraftTrack } from './spacecraft';

const DIR = new URL('../../public/data/satellites/', import.meta.url);
const read = <T>(file: string) => JSON.parse(readFileSync(new URL(file, DIR), 'utf8')) as T;
const index = read<{ satellites: SatelliteEntry[] }>('index.json');
const sats = new Map<string, Satellite>(index.satellites.map((s) => [s.id, { ...s, track: read<SpacecraftTrack>(`${s.id}.json`) }]));
const sat = (id: string) => sats.get(id)!;
const norm = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
const jdOfDate = (iso: string) => Date.parse(iso) / 86_400_000 + 2440587.5;

describe('Dateien', () => {
  it('index.json nennt die drei L2-Teleskope; Abdeckung = Spur, ein geozentrischer Abschnitt', () => {
    expect(index.satellites.map((s) => [s.id, s.name, s.kind, s.source])).toEqual([
      ['jwst', 'James Webb (JWST)', 'telescope', 'track'],
      ['euclid', 'Euclid', 'telescope', 'track'],
      ['gaia', 'Gaia', 'telescope', 'track'],
    ]);
    for (const s of sats.values()) {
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
    const gaia = sat('gaia');
    expect(gaia.endJd).toBe(jdOfDate('2025-03-27'));
    expect(clampToCoverage([gaia.startJd, gaia.endJd], jdOfDate('2026-12-24'))).toBe(jdOfDate('2025-03-26'));
  });
});

describe('satellitePosition', () => {
  it('trifft Horizons auf < 4e-3 · d (12 Zeitpunkte je Spur neben dem Raster)', () => {
    for (const s of sats.values()) {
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
    for (const s of sats.values()) {
      expect(satellitePosition(s, s.startJd)).not.toBeNull();
      expect(satellitePosition(s, s.endJd)).not.toBeNull();
      expect(satellitePosition(s, s.startJd - 1e-3)).toBeNull();
      expect(satellitePosition(s, s.endJd + 1e-3)).toBeNull();
    }
  });
  it('L2 liegt komprimiert bei 9,3–10,0 Erdradien der Szene (nach 100 d Anflug, Gaia bis zur Abschaltung)', () => {
    const r = sceneRadius(6371, COMPRESSED);
    for (const s of sats.values()) {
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
