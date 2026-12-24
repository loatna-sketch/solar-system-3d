import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { sceneEarthOffset, type ScaleConfig } from '../scale';
import type { Vec3 } from '../sim/kepler';
import { satellitePosition, type Satellite, type SatelliteEntry } from '../sim/satellites';
import type { SpacecraftTrack } from '../sim/spacecraft';
import { anchorPoints } from './orbitAnchor';
import { localRanges, MARKER_PX, OPACITY_FUTURE, OPACITY_PAST, subdivideSection } from './spacecraft';

/** Marker und Spur (ADR 0011, M14.2); Raumsonden sind blau, Satelliten grün */
export const SATELLITE_MARKER_COLOR = '#c8f7c5';
export const SATELLITE_TRACK_COLOR = '#7fd98a';
/** Zeitfenster der an der Erde verankerten Spur um jd (Tage) */
export const SATELLITE_WINDOW_DAYS = 90;

export async function loadSatellites(): Promise<Satellite[] | null> {
  try {
    const base = `${import.meta.env.BASE_URL}data/satellites/`;
    const res = await fetch(`${base}index.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const entries = ((await res.json()) as { satellites: SatelliteEntry[] }).satellites;
    return await Promise.all(
      entries.map(async (e) => {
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
  /** Spuren zeichnen (`orbits`); der Marker bleibt davon unberührt */
  tracks: boolean;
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

interface Item {
  sat: Satellite;
  obj: SatelliteObject;
  t: number[];
  au: Vec3[];
  pts: Vec3[];
  builtStamp: number;
  attr: THREE.BufferAttribute;
  past: THREE.Line;
  future: THREE.Line;
}

function createItem(sat: Satellite, group: THREE.Group): Item {
  const sub = subdivideSection(sat.track.sections[0]);
  const attr = new THREE.BufferAttribute(new Float32Array(sub.t.length * 3), 3);
  attr.setUsage(THREE.DynamicDrawUsage);
  const mkLine = (opacity: number): THREE.Line => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', attr);
    const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: SATELLITE_TRACK_COLOR, transparent: true, opacity, depthWrite: false }));
    line.frustumCulled = false;
    line.visible = false;
    group.add(line);
    return line;
  };
  const marker = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3)),
    new THREE.PointsMaterial({ color: SATELLITE_MARKER_COLOR, size: MARKER_PX, sizeAttenuation: false }),
  );
  marker.frustumCulled = false;
  marker.visible = false;
  const div = document.createElement('div');
  div.className = 'label label-craft';
  div.textContent = sat.name;
  div.dataset.id = sat.id;
  const label = new CSS2DObject(div);
  marker.add(label);
  group.add(marker);
  return {
    sat,
    obj: { id: sat.id, name: sat.name, root: marker, label, active: false },
    t: sub.t,
    au: sub.r,
    pts: sub.r.map(() => [0, 0, 0] as Vec3),
    builtStamp: -1,
    attr,
    past: mkLine(OPACITY_PAST),
    future: mkLine(OPACITY_FUTURE),
  };
}

const offset: Vec3 = [0, 0, 0];

function updateItem(item: Item, ctx: SatelliteContext): void {
  const { obj, past, future } = item;
  const r = satellitePosition(item.sat, ctx.jd);
  obj.active = r !== null && !ctx.sandbox && ((ctx.group && ctx.detail) || ctx.focusId === obj.id);
  obj.root.visible = obj.active;
  past.visible = future.visible = false;
  if (!obj.active || !r) return;

  sceneEarthOffset(r, ctx.cfg, offset);
  obj.root.position.set(ctx.earth[0] + offset[0], ctx.earth[1] + offset[1], ctx.earth[2] + offset[2]);
  if (!ctx.tracks) return;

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
