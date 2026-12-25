import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AU_KM, COMPRESSED, EARTH_RADIUS_KM, REAL, sceneEarthOffset, sceneRadius } from '../scale';
import type { Vec3 } from '../sim/kepler';
import { gpsPosition, orbitNormal, orbitPeriodDays, GEO, GPS, satelliteOrbit, satellitePosition, type ElementSatellite, type Satellite, type SatelliteEntry } from '../sim/satellites';
import type { SpacecraftTrack } from '../sim/spacecraft';
import { slowedSpeed, SPEEDS } from '../ui/shareState';
import { CameraController, type FocusTarget } from './cameraController';
import { hidesTarget } from './occluderFade';
import { createReferenceOrbits, createSatelliteScene, orbitsTooFast, satelliteFocusRadius, SATELLITE_WINDOW_DAYS, type SatelliteContext } from './satellites';
import { subdivideSection } from './spacecraft';

const DIR = new URL('../../public/data/satellites/', import.meta.url);
const read = (file: string) => JSON.parse(readFileSync(new URL(file, DIR), 'utf8')) as unknown;
const sats: Satellite[] = (read('index.json') as { satellites: SatelliteEntry[] }).satellites.map((e) =>
  e.source === 'track' ? { ...e, track: read(`${e.id}.json`) as SpacecraftTrack } : e,
);
const jwst = sats.find((s) => s.id === 'jwst') as Extract<Satellite, { source: 'track' }>;
const iss = sats.find((s) => s.id === 'iss') as ElementSatellite;
const hubble = sats.find((s) => s.id === 'hubble') as ElementSatellite;
const chandra = sats.find((s) => s.id === 'chandra') as ElementSatellite;
const tess = sats.find((s) => s.id === 'tess') as ElementSatellite;
const jd = jwst.startJd + 500;

const scene = (list: Satellite[] = [jwst]) => {
  vi.stubGlobal('document', { createElement: () => ({ style: {}, dataset: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {} }) });
  return createSatelliteScene(list);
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
  simDaysPerSecond: 0,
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

describe('Bahnringe der Erdorbiter (M14.4)', () => {
  const ringOf = (s: ReturnType<typeof scene>) => lines(s).find((l): l is THREE.LineLoop => l instanceof THREE.LineLoop)!;
  const verts = (l: THREE.Line) => {
    const a = l.geometry.getAttribute('position') as THREE.BufferAttribute;
    return Array.from({ length: a.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(a, i));
  };
  const marker = (s: ReturnType<typeof scene>) => s.satellites[0].root;
  const dot = (s: ReturnType<typeof scene>) => (marker(s).material as THREE.PointsMaterial).visible;
  const HOUR = 1 / 24;

  it('Ring mit 256 Segmenten an der Erde, Deckkraft 0,5; ohne Bahnlinien nur der Punkt', () => {
    const s = scene([iss]);
    s.update(ctx());
    const ring = ringOf(s);
    expect(ring.visible).toBe(true);
    expect(ring.position.toArray()).toEqual([8, 0, 1]);
    expect(verts(ring)).toHaveLength(256);
    expect((ring.material as THREE.LineBasicMaterial).opacity).toBe(0.5);
    s.update(ctx({ tracks: false }));
    expect(ring.visible).toBe(false);
    expect(marker(s).visible).toBe(true);
    s.update(ctx({ detail: false }));
    expect(ring.visible || marker(s).visible).toBe(false);
  });

  it('Schwelle: Pause und „1 Stunde/s“ Punkt, ab „1 Tag/s“ Ring mit Label am nördlichsten Ringpunkt', () => {
    for (const sat of [iss, hubble]) {
      const s = scene([sat]);
      for (const rate of [0, HOUR]) {
        s.update(ctx({ simDaysPerSecond: rate }));
        expect(dot(s)).toBe(true);
      }
      s.update(ctx({ simDaysPerSecond: 1 }));
      expect(dot(s)).toBe(false);
      expect(marker(s).visible).toBe(true); // das Label hängt am Marker
      const rel = marker(s).position.clone().sub(new THREE.Vector3(8, 0, 1));
      const pts = verts(ringOf(s));
      expect(Math.min(...pts.map((p) => p.distanceTo(rel)))).toBeLessThan(1e-6);
      expect(rel.y).toBeCloseTo(Math.max(...pts.map((p) => p.y)), 6);
      s.update(ctx({ simDaysPerSecond: 0 }));
      expect(dot(s)).toBe(true);
    }
  });

  it('real und komprimiert: Marker = Erde + Versatz, Ring über der Erdkugel', () => {
    for (const cfg of [COMPRESSED, REAL]) {
      const s = scene([iss]);
      s.update(ctx({ cfg }));
      const want = new THREE.Vector3(...sceneEarthOffset(satellitePosition(iss, jd)!, cfg)).add(new THREE.Vector3(8, 0, 1));
      expect(marker(s).position.distanceTo(want)).toBeLessThan(1e-9);
      const r = sceneRadius(EARTH_RADIUS_KM, cfg);
      for (const p of verts(ringOf(s))) expect(p.length()).toBeGreaterThan(r);
    }
  });

  it('fokussiert: Neubau ab 0,003° Knotendrift', () => {
    const s = scene([iss]);
    s.update(ctx({ focusId: 'iss' }));
    const attr = ringOf(s).geometry.getAttribute('position') as THREE.BufferAttribute;
    const version = attr.version;
    s.update(ctx({ focusId: 'iss', jd: jd + 0.0005 })); // ≈ 0,0025°
    expect(attr.version).toBe(version);
    s.update(ctx({ focusId: 'iss', jd: jd + 0.01 }));
    expect(attr.version).toBeGreaterThan(version);
  });

  it('Neubau bei Maßstabswechsel oder Knotendrift > 1°; bei sehr schnellem Knoten bleibt der Ring stehen', () => {
    const s = scene([iss]);
    s.update(ctx());
    const attr = ringOf(s).geometry.getAttribute('position') as THREE.BufferAttribute;
    let version = attr.version;
    const rebuilt = (over: Partial<SatelliteContext>) => {
      s.update(ctx(over));
      const changed = attr.version > version;
      version = attr.version;
      return changed;
    };
    // ISS: Knoten ≈ −4,95°/d
    expect(rebuilt({ jd: jd + 0.1 })).toBe(false);
    expect(rebuilt({ jd: jd + 0.3 })).toBe(true);
    expect(rebuilt({ jd: jd + 0.3, scaleStamp: 2 })).toBe(true);
    // „1 Jahr/s“: Knoten dreht ≈ 5×/s → Lage bleibt, nur der Maßstab baut neu
    expect(rebuilt({ jd: jd + 100, scaleStamp: 2, simDaysPerSecond: 365.25 })).toBe(false);
    expect(rebuilt({ jd: jd + 100, scaleStamp: 3, simDaysPerSecond: 365.25 })).toBe(true);
    const built = new THREE.Vector3(...sceneEarthOffset(satelliteOrbit(iss, jd + 0.3)[0], COMPRESSED));
    expect(verts(ringOf(s))[0].distanceTo(built)).toBeLessThan(1e-6);
    expect(rebuilt({ jd: jd + 100, scaleStamp: 3 })).toBe(true);
    const n = new THREE.Vector3(...sceneEarthOffset(orbitNormal(iss, jd + 100), REAL)).normalize();
    for (const p of verts(ringOf(s))) expect(Math.abs(p.normalize().dot(n))).toBeLessThan(1e-5);
  });
});

describe('Nahfokus auf Erdorbiter (M14.5)', () => {
  it('Fokusradius = halbe Höhe, höchstens 1000 km; L2 unverändert', () => {
    for (const cfg of [COMPRESSED, REAL]) {
      const r = sceneRadius(EARTH_RADIUS_KM, cfg);
      for (const sat of [iss, hubble]) {
        const height = new THREE.Vector3(...sceneEarthOffset(satellitePosition(sat, jd)!, cfg)).length() - r;
        expect(satelliteFocusRadius(sat, cfg)).toBeCloseTo(height / 2, 12);
        expect(satelliteFocusRadius(sat, cfg)).toBeLessThan(sceneRadius(1000, cfg));
      }
      expect(satelliteFocusRadius(jwst, cfg)).toBe(sceneRadius(1000, cfg));
    }
    expect(satelliteFocusRadius(iss, COMPRESSED)).toBeCloseTo(0.0055, 4);
  });

  it('Blick von oben: senkrecht über dem Satelliten, dreht über den Umlauf mit, nie in der Erde', () => {
    for (const cfg of [COMPRESSED, REAL]) {
      for (const sat of [iss, hubble, chandra, tess]) {
        const earth = new THREE.Object3D();
        earth.position.set(8, 0, 1);
        const r = sceneRadius(EARTH_RADIUS_KM, cfg);
        const center: FocusTarget = { id: 'earth', object: earth, radius: r };
        const marker = new THREE.Object3D();
        const at = (t: number) => marker.position.set(...sceneEarthOffset(satellitePosition(sat, t)!, cfg)).add(earth.position);
        const period = orbitPeriodDays(sat);
        const camera = new THREE.PerspectiveCamera();
        camera.position.set(8, 5, 1);
        const target = new THREE.Vector3();
        const controller = new CameraController(camera, target, 45);
        const focus: FocusTarget = { id: sat.id, object: marker, radius: satelliteFocusRadius(sat, cfg), center };
        const radial = () => marker.position.clone().sub(earth.position);
        const tilt = () => camera.position.clone().sub(marker.position).angleTo(radial());
        at(jd);
        controller.focus(focus);
        for (let i = 1; i <= 60; i++) {
          at(jd + i * 0.0001); // der Satellit läuft während des Flugs weiter
          controller.update(0.03);
        }
        expect(controller.mode).toBe('following');
        expect(tilt()).toBeLessThan(1e-6);
        // Die ganze Erdkugel passt ins Bild
        expect(Math.asin(r / camera.position.distanceTo(earth.position))).toBeLessThan((camera.fov / 2) * (Math.PI / 180));
        for (let i = 1; i <= 40; i++) {
          at(jd + (period * i) / 40);
          controller.update(1 / 60);
          expect(tilt()).toBeLessThan(1e-6);
          expect(camera.position.distanceTo(earth.position)).toBeGreaterThan(r);
          expect(target.distanceTo(marker.position)).toBeLessThan(1e-9);
          expect(hidesTarget(camera.position, marker.position, focus.radius / 2, { center: earth.position, radius: r })).toBe(false); // Erde bleibt deckend
        }
        // Vom Nutzer gedrehte Kamera: die Neigung gegen die Senkrechte bleibt beim Mitdrehen erhalten
        const offset = camera.position.clone().sub(marker.position);
        const axis = offset.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
        camera.position.copy(marker.position).add(offset.applyAxisAngle(axis, 0.5));
        for (let i = 41; i <= 50; i++) {
          at(jd + (period * i) / 40);
          controller.update(1 / 60);
          expect(tilt()).toBeCloseTo(0.5, 6);
        }
      }
    }
  });
});

describe('Exzentrische Bahnen: Chandra und TESS (M14.8)', () => {
  const speed = (key: string) => SPEEDS.find((x) => x.key === key)!.daysPerSecond;

  it('Ring über der Erdkugel (auch im Perigäum), Fokusradius höchstens 1000 km, in beiden Maßstäben', () => {
    for (const cfg of [COMPRESSED, REAL]) {
      const r = sceneRadius(EARTH_RADIUS_KM, cfg);
      for (const sat of [chandra, tess]) {
        for (const q of satelliteOrbit(sat, jd)) expect(new THREE.Vector3(...sceneEarthOffset(q, cfg)).length()).toBeGreaterThan(r);
      }
      // Chandra kommt im Perigäum nahe (halbe Höhe zählt), TESS bleibt weit draußen
      expect(satelliteFocusRadius(chandra, cfg)).toBeLessThanOrEqual(sceneRadius(1000, cfg));
      expect(satelliteFocusRadius(tess, cfg)).toBe(sceneRadius(1000, cfg));
    }
  });

  it('die Auswahl bremst Chandra auf „1 Stunde/s“, TESS auf „1 Tag/s“', () => {
    expect(slowedSpeed(speed('year'), orbitPeriodDays(chandra))).toBe(speed('hour'));
    expect(slowedSpeed(speed('year'), orbitPeriodDays(tess))).toBe(speed('day'));
  });

  it('Punkt bzw. Ring: Chandra ab „1 Woche/s“, TESS ab „1 Monat/s“ nur Ring', () => {
    expect([orbitsTooFast(chandra, speed('day')), orbitsTooFast(chandra, speed('week'))]).toEqual([false, true]);
    expect([orbitsTooFast(tess, speed('week')), orbitsTooFast(tess, speed('month'))]).toEqual([false, true]);
  });

  it('TESS: die Drift des Perigäums allein baut den Ring neu', () => {
    const s = scene([tess]);
    const ring = () => Array.from((lines(s)[0].geometry.getAttribute('position').array as Float32Array).slice(0, 3));
    // 10 d: Knoten ≈ 0,37°, Perigäum (ϖ) ≈ 1,09°
    s.update(ctx({ jd }));
    const before = ring();
    s.update(ctx({ jd: jd + 8 }));
    expect(ring()).toEqual(before);
    s.update(ctx({ jd: jd + 10 }));
    expect(ring()).not.toEqual(before);
  });
});

describe('GPS-Punkte und GEO-Ring (M14.6)', () => {
  const make = () => {
    scene(); // stubbt `document`
    return createReferenceOrbits();
  };
  const loops = (s: ReturnType<typeof make>) => s.group.children.filter((c): c is THREE.LineLoop => c instanceof THREE.LineLoop);
  const dots = (s: ReturnType<typeof make>) => s.group.children.find((c): c is THREE.Points => c instanceof THREE.Points)!;
  const now = 2461400; // 2026/27

  it('6 GPS-Ringe + GEO-Ring mit Deckkraft 0,2, 24 Punkte zu 3 px, je ein Label', () => {
    const s = make();
    s.update(ctx({ jd: now }));
    expect(loops(s)).toHaveLength(7);
    for (const l of loops(s)) {
      expect(l.visible).toBe(true);
      expect((l.material as THREE.LineBasicMaterial).opacity).toBe(0.2);
      expect(l.position.toArray()).toEqual([8, 0, 1]);
    }
    expect(dots(s).geometry.getAttribute('position').count).toBe(24);
    expect((dots(s).material as THREE.PointsMaterial).size).toBe(3);
    expect(s.orbits.map((o) => [o.id, o.label.element.textContent])).toEqual([['gps', 'GPS'], ['geo', 'Geostationäre Bahn']]);
  });

  it('nur in Erdnähe mit Gruppe, nicht in der Sandbox; der Fokus zählt nicht; `orbits` nur für Ringe', () => {
    const s = make();
    const shown = (over: Partial<SatelliteContext>) => {
      s.update(ctx({ jd: now, ...over }));
      expect(s.orbits[0].active).toBe(s.orbits[1].active);
      for (const o of s.orbits) expect(o.root.visible).toBe(o.active);
      return s.orbits[0].active;
    };
    expect(shown({})).toBe(true);
    for (const over of [{ detail: false }, { group: false }, { sandbox: true }, { detail: false, focusId: 'gps' }]) {
      expect(shown(over)).toBe(false);
      expect(dots(s).visible || loops(s).some((l) => l.visible)).toBe(false);
    }
    expect(shown({ tracks: false })).toBe(true);
    expect(dots(s).visible).toBe(true);
    expect(loops(s).every((l) => !l.visible)).toBe(true);
  });

  it('ab GPS-Vollausbau 1995-07-17 und Syncom 3 (1964-08-19)', () => {
    const s = make();
    const active = (jd: number) => {
      s.update(ctx({ jd }));
      return s.orbits.map((o) => o.active);
    };
    expect(active(GEO.startJd - 1)).toEqual([false, false]);
    expect(active(GEO.startJd)).toEqual([false, true]);
    expect(dots(s).visible).toBe(false);
    expect(active(GPS.startJd)).toEqual([true, true]);
  });

  it('schnelle Zeit: ab „1 Tag/s“ nur Ringe, die Labels bleiben', () => {
    const s = make();
    s.update(ctx({ jd: now, simDaysPerSecond: 1 / 24 }));
    expect(dots(s).visible).toBe(true);
    s.update(ctx({ jd: now, simDaysPerSecond: 1 }));
    expect(dots(s).visible).toBe(false);
    expect(s.orbits[0].root.visible && loops(s)[0].visible).toBe(true);
  });

  it('beide Maßstäbe: Punkte = Versatz, Label am nördlichsten Ringpunkt, alles über der Erdkugel', () => {
    for (const [cfg, scaleStamp] of [[COMPRESSED, 1], [REAL, 2]] as const) {
      const s = make();
      s.update(ctx({ jd: now, cfg, scaleStamp }));
      const attr = dots(s).geometry.getAttribute('position') as THREE.BufferAttribute;
      const want = new THREE.Vector3(...sceneEarthOffset(gpsPosition(2, 3, now), cfg));
      expect(new THREE.Vector3().fromBufferAttribute(attr, 2 * 4 + 3).distanceTo(want)).toBeLessThan(1e-6);
      const [gps, geo] = s.orbits;
      for (const [orbit, ring] of [[gps, loops(s)[0]], [geo, loops(s)[6]]] as const) {
        const pos = ring.geometry.getAttribute('position') as THREE.BufferAttribute;
        const pts = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i));
        const rel = orbit.root.position.clone().sub(new THREE.Vector3(8, 0, 1));
        expect(rel.y).toBeCloseTo(Math.max(...pts.map((p) => p.y)), 6);
        expect(Math.min(...pts.map((p) => p.length()))).toBeGreaterThan(sceneRadius(EARTH_RADIUS_KM, cfg));
      }
    }
  });

  it('nicht pickbar, und kein Eintrag in den Satellitendaten (Liste und Suche speisen sich daraus)', () => {
    const { orbits } = make();
    expect(orbits.map((o) => o.pickable)).toEqual([false, false]);
    for (const o of orbits) expect(sats.map((x) => x.id)).not.toContain(o.id);
  });
});
