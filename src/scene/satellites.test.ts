import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AU_KM, COMPRESSED, REAL } from '../scale';
import type { Vec3 } from '../sim/kepler';
import { satellitePosition, type Satellite, type SatelliteEntry } from '../sim/satellites';
import type { SpacecraftTrack } from '../sim/spacecraft';
import { createSatelliteScene, SATELLITE_WINDOW_DAYS, type SatelliteContext } from './satellites';
import { subdivideSection } from './spacecraft';

const DIR = new URL('../../public/data/satellites/', import.meta.url);
const read = (file: string) => JSON.parse(readFileSync(new URL(file, DIR), 'utf8')) as unknown;
const sats: Satellite[] = (read('index.json') as { satellites: SatelliteEntry[] }).satellites.map((e) => ({ ...e, track: read(`${e.id}.json`) as SpacecraftTrack }));
const jwst = sats.find((s) => s.id === 'jwst')!;
const jd = jwst.startJd + 500;

const scene = () => {
  vi.stubGlobal('document', { createElement: () => ({ style: {}, dataset: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {} }) });
  return createSatelliteScene([jwst]);
};
const ctx = (over: Partial<SatelliteContext> = {}): SatelliteContext => ({
  jd,
  cfg: COMPRESSED,
  scaleStamp: 1,
  earth: [8, 0, 1],
  detail: true,
  focusId: null,
  group: true,
  sandbox: false,
  tracks: true,
  ...over,
});
const lines = (s: ReturnType<typeof scene>) => s.group.children.filter((c): c is THREE.Line => c instanceof THREE.Line);

afterEach(() => vi.unstubAllGlobals());

describe('Satellitenszene (ADR 0011)', () => {
  it('sichtbar nur mit Detailstufe der Erde oder im Fokus; Gruppe, Sandbox, Abdeckung', () => {
    const s = scene();
    const active = (over: Partial<SatelliteContext>) => {
      s.update(ctx(over));
      const [o] = s.satellites;
      expect(o.root.visible).toBe(o.active);
      expect(lines(s).some((l) => l.visible)).toBe(o.active);
      return o.active;
    };
    expect(active({})).toBe(true);
    expect(active({ detail: false })).toBe(false);
    expect(active({ group: false })).toBe(false);
    expect(active({ detail: false, group: false, focusId: 'jwst' })).toBe(true);
    expect(active({ focusId: 'jwst', sandbox: true })).toBe(false);
    expect(active({ jd: jwst.startJd - 1, focusId: 'jwst' })).toBe(false);
  });

  it('ohne Bahnlinien bleibt der Marker', () => {
    const s = scene();
    s.update(ctx({ tracks: false }));
    expect(s.satellites[0].root.visible).toBe(true);
    expect(lines(s).every((l) => !l.visible)).toBe(true);
  });

  it('real: Marker = Erde + exakter Versatz', () => {
    const s = scene();
    const earth: Vec3 = [8, 0, 1];
    s.update(ctx({ cfg: REAL, earth }));
    const [x, y, z] = satellitePosition(jwst, jd)!;
    const k = REAL.radiusFactor * AU_KM; // Szenen-Einheiten je AU
    const want = new THREE.Vector3(earth[0] + x * k, earth[1] + z * k, earth[2] - y * k);
    expect(s.satellites[0].root.position.distanceTo(want)).toBeLessThan(1e-9);
  });

  it('Spur an der Erde verankert, Fenster jd ± 90 d, Vertices nur bei Maßstabswechsel neu', () => {
    const s = scene();
    s.update(ctx());
    const [past, future] = lines(s);
    expect(past.position.toArray()).toEqual([8, 0, 1]);
    const attr = past.geometry.getAttribute('position') as THREE.BufferAttribute;
    expect(future.geometry.getAttribute('position')).toBe(attr);
    const version = attr.version;
    s.update(ctx({ earth: [1, 2, 3] }));
    expect(future.position.toArray()).toEqual([1, 2, 3]);
    expect(attr.version).toBe(version);
    s.update(ctx({ cfg: REAL, scaleStamp: 2 }));
    expect(attr.version).toBeGreaterThan(version);
    // Gezeichnete Vertices liegen in jd ± 90 d, und das Fenster ist ausgefüllt
    const { t } = subdivideSection(jwst.track.sections[0]);
    const first = past.geometry.drawRange.start;
    const last = future.geometry.drawRange.start + future.geometry.drawRange.count - 1;
    for (const [i, edge] of [[first, jd - SATELLITE_WINDOW_DAYS], [last, jd + SATELLITE_WINDOW_DAYS]] as const) {
      expect(Math.abs(t[i] - jd)).toBeLessThanOrEqual(SATELLITE_WINDOW_DAYS);
      expect(Math.abs(t[i] - edge)).toBeLessThan(5);
    }
  });
});
