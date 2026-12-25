import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AU_KM, COMPRESSED, EARTH_RADIUS_KM, REAL, sceneEarthDistance, sceneRadius } from '../scale';
import fixture from './__fixtures__/horizons-satellites.json';
import type { Vec3 } from './kepler';
import { equatorialToEcliptic } from './rotation';
import {
  geoOrbit, gpsOrbit, gpsPosition, orbitNormal, orbitPeriodDays, satelliteOrbit, satellitePosition, turnsPerSecond, GEO, GPS, GPS_PERIOD_DAYS,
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
  it('index.json: drei L2-Spuren (Abdeckung = Spur, ein geozentrischer Abschnitt), vier Erdorbiter als Elemente', () => {
    expect(index.satellites.map((s) => [s.id, s.name, s.kind, s.source])).toEqual([
      ['jwst', 'James Webb (JWST)', 'telescope', 'track'],
      ['euclid', 'Euclid', 'telescope', 'track'],
      ['gaia', 'Gaia', 'telescope', 'track'],
      ['iss', 'ISS', 'station', 'elements'],
      ['hubble', 'Hubble', 'telescope', 'elements'],
      ['chandra', 'Chandra', 'telescope', 'elements'],
      ['tess', 'TESS', 'telescope', 'elements'],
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

  /** Chandra und TESS (M14.8) schwanken stärker: Grenze 12°, keine Grenze für a (Störungen durch den Mond) */
  const circular = (s: ElementSatellite) => s.elements.e[0] === 0;

  it('nur Chandra und TESS sind exzentrisch, mit eigener Perigäumsrate', () => {
    expect(orbiters.filter((s) => !circular(s)).map((s) => s.id)).toEqual(['chandra', 'tess']);
    for (const s of orbiters) expect(s.elements.longPeri[1] === s.elements.longNode[1], s.id).toBe(circular(s));
  });

  it('Bahnnormale < 10° bzw. 12° (exzentrisch), bei Kreisbahnen a ± 1 %, gegen Horizons im Fit-Zeitraum', () => {
    for (const s of orbiters) {
      const truth = fixture.orbits.filter((x) => x.id === s.id);
      expect(truth).toHaveLength(6);
      for (const x of truth) {
        const n = orbitNormal(s, x.jd);
        expect(norm(n)).toBeCloseTo(1, 12);
        expect(angleDeg(n, x.normal as Vec3), `${s.id} ${x.jd}`).toBeLessThan(circular(s) ? 10 : 12);
        if (circular(s)) expect(Math.abs(s.elements.a[0] / x.a - 1), `${s.id} a`).toBeLessThan(0.01);
      }
    }
  });

  it('Phase: Kreisbahnen kurz nach der Anschlusszeile < 10°, exzentrische im Median über den Fit-Zeitraum < 20° bzw. 45°', () => {
    const errors = (id: string) =>
      fixture.phases.filter((x) => x.id === id).map((x) => angleDeg(satellitePosition(sat(id), x.jd)!, x.r as Vec3)).sort((a, b) => a - b);
    for (const id of ['iss', 'hubble']) {
      expect(errors(id)).toHaveLength(1);
      expect(errors(id)[0], id).toBeLessThan(10);
    }
    // TESS: der Rest ist Mondstörung
    for (const [id, limit] of [['chandra', 20], ['tess', 45]] as const) {
      expect(errors(id)).toHaveLength(12);
      expect(errors(id)[6], id).toBeLessThan(limit);
    }
  });

  it('Umlaufzeit: ISS und Hubble 90–98 min, Chandra ≈ 63,5 h, TESS ≈ 330 h', () => {
    const hours = (id: string) => orbitPeriodDays(sat(id) as ElementSatellite) * 24;
    for (const id of ['iss', 'hubble']) {
      expect(hours(id) * 60).toBeGreaterThan(90);
      expect(hours(id) * 60).toBeLessThan(98);
    }
    expect(Math.abs(hours('chandra') / 63.5 - 1)).toBeLessThan(0.01);
    expect(Math.abs(hours('tess') / 329.8 - 1)).toBeLessThan(0.01);
  });

  it('Ort liegt auf dem Ring, senkrecht zur Bahnnormale; Abstand zwischen Perigäum und Apogäum', () => {
    for (const s of orbiters) {
      const jd = s.startJd + 9000.3;
      const p = satellitePosition(s, jd)!;
      const n = orbitNormal(s, jd);
      expect(Math.abs(p[0] * n[0] + p[1] * n[1] + p[2] * n[2]) / norm(p)).toBeLessThan(1e-9);
      const [a, e] = [s.elements.a[0], s.elements.e[0]];
      for (const q of [p, ...satelliteOrbit(s, jd)]) {
        expect(norm(q) / a).toBeGreaterThan(1 - e - 1e-9);
        expect(norm(q) / a).toBeLessThan(1 + e + 1e-9);
      }
    }
  });

  it('in beiden Maßstäben über der Erdkugel', () => {
    for (const cfg of [COMPRESSED, REAL]) {
      for (const s of orbiters) {
        expect(s.elements.a[0] * (1 - s.elements.e[0]) * AU_KM).toBeGreaterThan(EARTH_RADIUS_KM);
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

describe('GPS und GEO (ADR 0011, M14.6)', () => {
  const pole = equatorialToEcliptic([0, 0, 1]);
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const normal = (a: Vec3, b: Vec3): Vec3 => {
    const n = cross(a, b);
    const l = norm(n);
    return [n[0] / l, n[1] / l, n[2] / l];
  };
  const jd = jdOfDate('2026-12-25');
  const planes = Array.from({ length: GPS.planes }, (_, k) => gpsOrbit(k));
  const normals = planes.map((ring) => normal(ring[0], ring[64]));

  it('6 Ebenen mit i = 55° zum Äquator, Knoten alle 60°, Radius 26 560 km', () => {
    expect(planes).toHaveLength(6);
    for (const [k, n] of normals.entries()) {
      expect(Math.abs((Math.acos(dot(n, pole)) * 180) / Math.PI - 55)).toBeLessThan(1e-9);
      for (const p of planes[k]) {
        expect(norm(p) * AU_KM).toBeCloseTo(26_560, 6);
        expect(Math.abs(dot(p, n)) * AU_KM).toBeLessThan(1e-6);
      }
      // Knotenrichtung: erster Ringpunkt, gegen die vorige Ebene um 60° gedreht
      const prev = planes[(k + 5) % 6][0];
      expect((Math.acos(dot(planes[k][0], prev) / (norm(planes[k][0]) * norm(prev))) * 180) / Math.PI).toBeCloseTo(60, 9);
    }
  });

  it('24 Punkte: je 4 im Abstand 90° auf ihrer Ebene, 15° Versatz je Ebene, Umlauf ≈ 11,97 h', () => {
    expect(GPS.planes * GPS.perPlane).toBe(24);
    expect(GPS_PERIOD_DAYS * 24).toBeCloseTo(11.97, 2);
    for (let k = 0; k < GPS.planes; k++) {
      const pts = [0, 1, 2, 3].map((s) => gpsPosition(k, s, jd));
      for (const [s, p] of pts.entries()) {
        expect(norm(p) * AU_KM).toBeCloseTo(26_560, 6);
        expect(Math.abs(dot(p, normals[k])) * AU_KM).toBeLessThan(1e-3);
        expect(dot(p, pts[(s + 1) % 4]) / (norm(p) * norm(p))).toBeCloseTo(0, 9);
      }
      const later = gpsPosition(k, 0, jd + GPS_PERIOD_DAYS);
      expect(Math.hypot(later[0] - pts[0][0], later[1] - pts[0][1], later[2] - pts[0][2]) * AU_KM).toBeLessThan(1e-2);
    }
    // Versatz: Ebene 1 läuft Ebene 0 um 15° voraus (Winkel ab dem Knoten)
    const angle = (k: number) => {
      const p = gpsPosition(k, 0, jd);
      const node = planes[k][0];
      const ahead = planes[k][64];
      return (Math.atan2(dot(p, ahead), dot(p, node)) * 180) / Math.PI;
    };
    expect((((angle(1) - angle(0)) % 360) + 360) % 360).toBeCloseTo(15, 6);
  });

  it('GEO: Kreis von 42 164 km senkrecht zum Erdpol', () => {
    for (const p of geoOrbit()) {
      expect(norm(p) * AU_KM).toBeCloseTo(GEO.radiusKm, 6);
      expect(Math.abs(dot(p, pole) / norm(p))).toBeLessThan(1e-12);
    }
  });
});
