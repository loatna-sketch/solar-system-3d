import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { EARTH_RADIUS_KM, sceneEarthDistance, sceneEarthOffset, sceneRadius, type ScaleConfig } from '../scale';
import type { Vec3 } from '../sim/kepler';
import {
  geoOrbit, gpsOrbit, gpsPosition, orbitPeriodDays, satelliteOrbit, satellitePosition, turnsPerSecond, GEO, GPS, GPS_PERIOD_DAYS, RING_SEGMENTS,
  type ElementSatellite, type Satellite, type SatelliteEntry, type TrackSatellite,
} from '../sim/satellites';
import type { SpacecraftTrack } from '../sim/spacecraft';
import { DAYS_PER_CENTURY } from '../sim/time';
import { anchorPoints } from './orbitAnchor';
import { CRAFT_FOCUS_RADIUS_KM, localRanges, MARKER_PX, OPACITY_FUTURE, OPACITY_PAST, subdivideSection } from './spacecraft';

/** Marker und Spur (ADR 0011, M14.2); Raumsonden sind blau, Satelliten grün */
export const SATELLITE_MARKER_COLOR = '#c8f7c5';
export const SATELLITE_TRACK_COLOR = '#7fd98a';
/** Zeitfenster der an der Erde verankerten Spur um jd (Tage) */
export const SATELLITE_WINDOW_DAYS = 90;
/** Bahnring der Erdorbiter (M14.4) */
export const SATELLITE_RING_OPACITY = 0.5;
/** Neubau des Rings ab dieser Knoten- oder Perigäumsdrift (Grad) */
export const RING_DRIFT_DEG = 1;
/** Bahnringe von GPS und GEO (M14.6), reine Anzeige */
export const REFERENCE_RING_OPACITY = 0.2;
export const GPS_POINT_PX = 3;
/** Schwelle beim fokussierten Satelliten: ≈ 0,4 km Versatz bei der ISS, ≈ 1 Neubau/s bei „1 Minute/s“ */
export const RING_DRIFT_FOCUS_DEG = 0.003;

/**
 * Fokusradius (ADR 0011, M14.5): 1000 km wie die Raumsonden, bei Erdorbitern höchstens die halbe Szenenhöhe
 * des Perigäums über der Erdkugel. Daraus folgen Flugabstand (6 ×) und Zoomgrenze (1,5 ×).
 */
export function satelliteFocusRadius(sat: Satellite, cfg: ScaleConfig): number {
  const max = sceneRadius(CRAFT_FOCUS_RADIUS_KM, cfg);
  if (sat.source !== 'elements') return max;
  const perigeeAu = sat.elements.a[0] * (1 - sat.elements.e[0]);
  return Math.min(max, (sceneEarthDistance(perigeeAu, cfg) - sceneRadius(EARTH_RADIUS_KM, cfg)) / 2);
}

/** Erdorbiter schneller als 1 Umlauf/s: Punkt und Modell aus, das Label sitzt am Ring (ADR 0011) */
export function orbitsTooFast(sat: Satellite, simDaysPerSecond: number): boolean {
  return sat.source === 'elements' && turnsPerSecond(orbitPeriodDays(sat), simDaysPerSecond) > 1;
}

export async function loadSatellites(): Promise<Satellite[] | null> {
  try {
    const base = `${import.meta.env.BASE_URL}data/satellites/`;
    const res = await fetch(`${base}index.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const entries = ((await res.json()) as { satellites: SatelliteEntry[] }).satellites;
    return await Promise.all(
      entries.map(async (e): Promise<Satellite> => {
        if (e.source === 'elements') return e;
        const r = await fetch(`${base}${e.id}.json`);
        if (!r.ok) throw new Error(`${e.id}: HTTP ${r.status}`);
        return { ...e, track: (await r.json()) as SpacecraftTrack };
      }),
    );
  } catch (err) {
    console.warn('Satelliten nicht geladen', err);
    return null;
  }
}

export interface SatelliteContext {
  jd: number;
  cfg: ScaleConfig;
  /** Zählt Maßstabsänderungen */
  scaleStamp: number;
  /** Szenenort der Erde */
  earth: Vec3;
  /** Detailstufe der Erde (isMoonDetailVisible) */
  detail: boolean;
  /** Fokussiertes Objekt: erscheint auch ohne Detailstufe und bei ausgeblendeter Gruppe */
  focusId: string | null;
  /** Gruppe `sats` eingeblendet */
  group: boolean;
  sandbox: boolean;
  /** Spuren und Ringe zeichnen (`orbits`); der Marker bleibt davon unberührt */
  tracks: boolean;
  /** Tempo der Uhr (Tage je Sekunde), bei Pause 0 */
  simDaysPerSecond: number;
}

export interface SatelliteObject {
  id: string;
  name: string;
  /** Marker (`Points`), trägt das Label */
  root: THREE.Points;
  label: CSS2DObject;
  /** jd liegt in der Abdeckung und der Satellit ist sichtbar */
  active: boolean;
}

export interface SatelliteScene {
  group: THREE.Group;
  satellites: SatelliteObject[];
  update(ctx: SatelliteContext): void;
}

interface Base {
  obj: SatelliteObject;
  marker: THREE.PointsMaterial;
}

interface TrackItem extends Base {
  sat: TrackSatellite;
  t: number[];
  au: Vec3[];
  pts: Vec3[];
  builtStamp: number;
  attr: THREE.BufferAttribute;
  past: THREE.Line;
  future: THREE.Line;
}

interface RingItem extends Base {
  sat: ElementSatellite;
  pts: Vec3[];
  builtStamp: number;
  /** Zeitpunkt, für den der Ring gebaut ist */
  builtJd: number;
  /** Index des ekliptisch nördlichsten Ringpunkts */
  top: number;
  ring: THREE.LineLoop;
}

type Item = TrackItem | RingItem;

function lineOf<T extends THREE.Line>(Type: new (g: THREE.BufferGeometry, m: THREE.Material) => T, attr: THREE.BufferAttribute, opacity: number, group: THREE.Group): T {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', attr);
  const line = new Type(geometry, new THREE.LineBasicMaterial({ color: SATELLITE_TRACK_COLOR, transparent: true, opacity, depthWrite: false }));
  line.frustumCulled = false;
  line.visible = false;
  group.add(line);
  return line;
}

function createLabel(id: string, text: string): CSS2DObject {
  const div = document.createElement('div');
  div.className = 'label label-craft';
  div.textContent = text;
  div.dataset.id = id;
  return new CSS2DObject(div);
}

function createMarker(sat: Satellite, group: THREE.Group): Base {
  const marker = new THREE.PointsMaterial({ color: SATELLITE_MARKER_COLOR, size: MARKER_PX, sizeAttenuation: false });
  const root = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3)), marker);
  root.frustumCulled = false;
  root.visible = false;
  const label = createLabel(sat.id, sat.name);
  root.add(label);
  group.add(root);
  return { obj: { id: sat.id, name: sat.name, root, label, active: false }, marker };
}

const dynamicAttribute = (count: number) => new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);

function createItem(sat: Satellite, group: THREE.Group): Item {
  const base = createMarker(sat, group);
  if (sat.source === 'elements') {
    const ring = lineOf(THREE.LineLoop, dynamicAttribute(RING_SEGMENTS), SATELLITE_RING_OPACITY, group);
    const pts = Array.from({ length: RING_SEGMENTS }, () => [0, 0, 0] as Vec3);
    return { ...base, sat, pts, builtStamp: -1, builtJd: NaN, top: 0, ring };
  }
  const sub = subdivideSection(sat.track.sections[0]);
  const attr = dynamicAttribute(sub.t.length);
  return {
    ...base,
    sat,
    t: sub.t,
    au: sub.r,
    pts: sub.r.map(() => [0, 0, 0] as Vec3),
    builtStamp: -1,
    attr,
    past: lineOf(THREE.Line, attr, OPACITY_PAST, group),
    future: lineOf(THREE.Line, attr, OPACITY_FUTURE, group),
  };
}

const offset: Vec3 = [0, 0, 0];

function updateTrack(item: TrackItem, ctx: SatelliteContext): void {
  const { past, future } = item;
  // Spur relativ zur Erde: Vertices nur bei Maßstabswechsel neu
  if (item.builtStamp !== ctx.scaleStamp) {
    item.au.forEach((a, i) => sceneEarthOffset(a, ctx.cfg, item.pts[i]));
    anchorPoints(item.pts, [0, 0, 0], item.attr.array as Float32Array);
    item.attr.needsUpdate = true;
    item.builtStamp = ctx.scaleStamp;
  }
  past.position.set(...ctx.earth);
  future.position.set(...ctx.earth);
  const range = localRanges(item.t, ctx.jd, SATELLITE_WINDOW_DAYS);
  past.visible = range.pastCount >= 2;
  future.visible = range.futureCount >= 2;
  past.geometry.setDrawRange(range.pastStart, range.pastCount);
  future.geometry.setDrawRange(range.futureStart, range.futureCount);
}

/**
 * Ring neu bauen bei Maßstabswechsel oder Knoten- bzw. Perigäumsdrift > 1°, beim fokussierten Satelliten schon ab 0,003°
 * (im Nahfokus läge der Punkt sonst sichtbar neben seinem Ring); dreht der Knoten schneller als 1×/s, bleibt die Lage stehen.
 */
function updateRing(item: RingItem, ctx: SatelliteContext): void {
  // Exzentrische Bahnen (M14.8) drehen sich auch im Perigäum; es zählt die schnellere der beiden Raten
  const { longNode, longPeri } = item.sat.elements;
  const driftDegPerDay = Math.max(Math.abs(longNode[1]), Math.abs(longPeri[1])) / DAYS_PER_CENTURY;
  const frozen = turnsPerSecond(360 / driftDegPerDay, ctx.simDaysPerSecond) > 1;
  const drifted = !frozen && driftDegPerDay * Math.abs(ctx.jd - item.builtJd) > (ctx.focusId === item.obj.id ? RING_DRIFT_FOCUS_DEG : RING_DRIFT_DEG);
  if (item.builtStamp === ctx.scaleStamp && !drifted) return;
  if (!frozen || Number.isNaN(item.builtJd)) item.builtJd = ctx.jd;
  satelliteOrbit(item.sat, item.builtJd).forEach((p, i) => sceneEarthOffset(p, ctx.cfg, item.pts[i]));
  item.top = item.pts.reduce((best, p, i) => (p[1] > item.pts[best][1] ? i : best), 0);
  const attr = item.ring.geometry.getAttribute('position') as THREE.BufferAttribute;
  anchorPoints(item.pts, [0, 0, 0], attr.array as Float32Array);
  attr.needsUpdate = true;
  item.builtStamp = ctx.scaleStamp;
}

function updateItem(item: Item, ctx: SatelliteContext): void {
  const { obj, marker } = item;
  const r = satellitePosition(item.sat, ctx.jd);
  obj.active = r !== null && !ctx.sandbox && ((ctx.group && ctx.detail) || ctx.focusId === obj.id);
  obj.root.visible = obj.active;
  if ('ring' in item) item.ring.visible = obj.active && ctx.tracks;
  else item.past.visible = item.future.visible = false;
  if (!obj.active || !r) return;

  sceneEarthOffset(r, ctx.cfg, offset);
  if ('ring' in item) {
    updateRing(item, ctx);
    item.ring.position.set(...ctx.earth);
    // Schneller als 1 Umlauf/s: Punkt aus, das Label sitzt am nördlichsten Ringpunkt (ADR 0011)
    const fast = orbitsTooFast(item.sat, ctx.simDaysPerSecond);
    marker.visible = !fast;
    if (fast) [offset[0], offset[1], offset[2]] = item.pts[item.top];
  } else if (ctx.tracks) updateTrack(item, ctx);
  obj.root.position.set(ctx.earth[0] + offset[0], ctx.earth[1] + offset[1], ctx.earth[2] + offset[2]);
}

export function createSatelliteScene(satellites: readonly Satellite[]): SatelliteScene {
  const group = new THREE.Group();
  const items = satellites.map((s) => createItem(s, group));
  return {
    group,
    satellites: items.map((i) => i.obj),
    update(ctx) {
      for (const i of items) updateItem(i, ctx);
    },
  };
}

export interface ReferenceOrbit {
  id: 'gps' | 'geo';
  /** Sitzt am ekliptisch nördlichsten Ringpunkt und trägt das Label */
  root: THREE.Object3D;
  label: CSS2DObject;
  active: boolean;
  /** Reine Anzeige (ADR 0011) */
  pickable: false;
}

export interface ReferenceOrbitScene {
  group: THREE.Group;
  orbits: ReferenceOrbit[];
  update(ctx: SatelliteContext): void;
}

interface ReferenceItem {
  obj: ReferenceOrbit;
  startJd: number;
  au: Vec3[][];
  pts: Vec3[][];
  rings: THREE.LineLoop[];
  /** Nördlichster Punkt des ersten Rings, relativ zur Erde */
  top: Vec3;
  builtStamp: number;
}

function createReferenceItem(id: ReferenceOrbit['id'], text: string, startJd: number, au: Vec3[][], group: THREE.Group): ReferenceItem {
  const root = new THREE.Object3D();
  root.visible = false;
  const label = createLabel(id, text);
  root.add(label);
  group.add(root);
  return {
    obj: { id, root, label, active: false, pickable: false },
    startJd,
    au,
    pts: au.map((ring) => ring.map(() => [0, 0, 0] as Vec3)),
    rings: au.map(() => lineOf(THREE.LineLoop, dynamicAttribute(RING_SEGMENTS), REFERENCE_RING_OPACITY, group)),
    top: [0, 0, 0],
    builtStamp: -1,
  };
}

/** Ringe relativ zur Erde: idealisiert und ohne Präzession, daher nur bei Maßstabswechsel neu */
function buildRings(item: ReferenceItem, ctx: SatelliteContext): void {
  item.au.forEach((ring, k) => {
    ring.forEach((p, i) => sceneEarthOffset(p, ctx.cfg, item.pts[k][i]));
    const attr = item.rings[k].geometry.getAttribute('position') as THREE.BufferAttribute;
    anchorPoints(item.pts[k], [0, 0, 0], attr.array as Float32Array);
    attr.needsUpdate = true;
  });
  item.top = item.pts[0].reduce((best, p) => (p[1] > best[1] ? p : best));
  item.builtStamp = ctx.scaleStamp;
}

/**
 * GPS-Punkte und GEO-Ring (ADR 0011, M14.6): nur Anzeige, unabhängig von den geladenen Satellitendaten,
 * nie fokussiert (`focusId` zählt nicht), Gruppe `sats` und Detailstufe der Erde wie die Satelliten.
 */
export function createReferenceOrbits(): ReferenceOrbitScene {
  const group = new THREE.Group();
  const gps = createReferenceItem('gps', 'GPS', GPS.startJd, Array.from({ length: GPS.planes }, (_, k) => gpsOrbit(k)), group);
  const geo = createReferenceItem('geo', 'Geostationäre Bahn', GEO.startJd, [geoOrbit()], group);
  const attr = dynamicAttribute(GPS.planes * GPS.perPlane);
  const dots = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', attr),
    new THREE.PointsMaterial({ color: SATELLITE_MARKER_COLOR, size: GPS_POINT_PX, sizeAttenuation: false }),
  );
  dots.frustumCulled = false;
  dots.visible = false;
  group.add(dots);
  const items = [gps, geo];
  return {
    group,
    orbits: items.map((i) => i.obj),
    update(ctx) {
      const shown = !ctx.sandbox && ctx.group && ctx.detail;
      for (const item of items) {
        const { obj, rings } = item;
        obj.active = shown && ctx.jd >= item.startJd;
        obj.root.visible = obj.active;
        for (const ring of rings) ring.visible = obj.active && ctx.tracks;
        if (!obj.active) continue;
        if (item.builtStamp !== ctx.scaleStamp) buildRings(item, ctx);
        for (const ring of rings) ring.position.set(...ctx.earth);
        obj.root.position.set(ctx.earth[0] + item.top[0], ctx.earth[1] + item.top[1], ctx.earth[2] + item.top[2]);
      }
      // Schneller als 1 Umlauf/s (ab „1 Tag/s“): nur die Ringe (ADR 0011)
      dots.visible = gps.obj.active && turnsPerSecond(GPS_PERIOD_DAYS, ctx.simDaysPerSecond) <= 1;
      if (!dots.visible) return;
      dots.position.set(...ctx.earth);
      for (let plane = 0; plane < GPS.planes; plane++) {
        for (let slot = 0; slot < GPS.perPlane; slot++) {
          sceneEarthOffset(gpsPosition(plane, slot, ctx.jd), ctx.cfg, offset);
          attr.setXYZ(plane * GPS.perPlane + slot, offset[0], offset[1], offset[2]);
        }
      }
      attr.needsUpdate = true;
    },
  };
}
