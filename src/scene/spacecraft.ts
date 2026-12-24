import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { bodies } from '../data/bodies';
import { AU_KM, sceneMoonOffset, sceneRadius, toScene, type ScaleConfig } from '../scale';
import type { Vec3 } from '../sim/kepler';
import { clampToCoverage, hermite, sampleTrack, spacecraftPosition, trackCoverage, type PlanetPosition, type SpacecraftTrack, type TrackSection } from '../sim/spacecraft';
import { anchorPoints } from './orbitAnchor';

/** Spur und Marker (ADR 0005, M8.2) */
export const TRACK_COLOR = '#5ec8e5';
export const MARKER_COLOR = '#bff0ff';
export const OPACITY_PAST = 0.85;
export const OPACITY_FUTURE = 0.25;
export const MARKER_PX = 6;
/** Hermite-Unterteilung je Stützpunktintervall */
export const SUBDIVISIONS = 8;
/** Zeitfenster der planetenlokalen Spur um jd (Tage) */
export const LOCAL_WINDOW_DAYS = 60;

export interface SpacecraftEncounter {
  body: string;
  start: number;
  end: number;
  closestJd: number;
  /** Orbiter: Periapsis der Einschussbahn (erstes lokales Minimum); Vorbeiflug: = closestJd (M8.9) */
  arrivalJd: number;
  closestKm: number;
}

export interface SpacecraftIndexEntry {
  id: string;
  name: string;
  startJd: number;
  endJd: number;
  encounters: SpacecraftEncounter[];
}

type CraftName = Pick<SpacecraftIndexEntry, 'id' | 'name'>;

/** Pseudo-Radius einer Sonde für Zoomgrenze und Flugabstand (km, ADR 0005, M8.3) */
export const CRAFT_FOCUS_RADIUS_KM = 1000;

/** Eine Begegnung, die als solche dargestellt wird. Der erste Abschnitt einer Datei ist der Start bei der Erde (Start < Z_Erde) und zählt nicht. */
export function isDisplayEncounter(track: SpacecraftTrack, sectionIndex: number): boolean {
  return sectionIndex > 0 && track.sections[sectionIndex].frame !== 'sun';
}

/** `focusedSystemId` einer fokussierten Sonde (M8.3): der Begegnungskörper, wenn jd in einer dargestellten Begegnung liegt, sonst `null` */
export function craftFocusSystem(track: SpacecraftTrack, jd: number): string | null {
  const s = sampleTrack(track, jd);
  return s && isDisplayEncounter(track, s.section) ? s.frame : null;
}

/** Begegnungen für die Anzeige: ohne den Start bei der Erde (beginnt mit der Abdeckung, M8.2) */
export function displayEncounters(entry: SpacecraftIndexEntry): SpacecraftEncounter[] {
  return entry.encounters.filter((e) => e.start > entry.startJd);
}

/** Sprungziel des Begegnungs-Buttons: 2 d vor der Ankunft (Orbiter: Einschuss-Periapsis, Vorbeiflug: größte Annäherung), in der Abdeckung */
export function encounterJumpJd(e: SpacecraftEncounter, coverage: readonly [number, number]): number {
  return clampToCoverage(coverage, e.arrivalJd - 2);
}

/** Hermite-unterteilte Zeiten und Positionen (im Rahmen des Abschnitts, AU) eines Abschnitts, inklusive beider Enden */
export function subdivideSection(section: TrackSection, n = SUBDIVISIONS): { t: number[]; r: Vec3[] } {
  const t: number[] = [];
  const r: Vec3[] = [];
  const m = section.t.length;
  const at = (a: number[], i: number): Vec3 => [a[3 * i], a[3 * i + 1], a[3 * i + 2]];
  for (let i = 0; i < m - 1; i++) {
    const t0 = section.t[i];
    const t1 = section.t[i + 1];
    const r0 = at(section.r, i);
    const v0 = at(section.v, i);
    const r1 = at(section.r, i + 1);
    const v1 = at(section.v, i + 1);
    for (let j = 0; j < n; j++) {
      const tt = t0 + ((t1 - t0) * j) / n;
      t.push(tt);
      r.push(j === 0 ? r0 : hermite(t0, r0, v0, t1, r1, v1, tt).r);
    }
  }
  t.push(section.t[m - 1]);
  r.push(at(section.r, m - 1));
  return { t, r };
}

/** Anzahl der Vertices mit t ≤ jd (0 vor Beginn, alle nach Ende, dazwischen monoton) */
export function drawRangeIndex(times: ArrayLike<number>, jd: number): number {
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= jd) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export interface LocalRanges {
  pastStart: number;
  pastCount: number;
  futureStart: number;
  futureCount: number;
}

/**
 * Draw-Ranges (Vertex-Indizes) der planetenlokalen Spur im Fenster [jd − W, jd + W] ∩ Abschnitt:
 * Vergangenheit bis zum letzten Vertex ≤ jd, Zukunft ab diesem Vertex (beide teilen ihn, die Linie bleibt geschlossen).
 */
export function localRanges(times: ArrayLike<number>, jd: number, windowDays = LOCAL_WINDOW_DAYS): LocalRanges {
  const empty: LocalRanges = { pastStart: 0, pastCount: 0, futureStart: 0, futureCount: 0 };
  const first = drawRangeIndex(times, jd - windowDays - 1e-9); // erster Vertex mit t ≥ jd − W
  const last = drawRangeIndex(times, jd + windowDays) - 1;
  if (last < first || last < 0) return empty;
  const k = drawRangeIndex(times, jd) - 1; // letzter Vertex ≤ jd
  const pastCount = k >= first ? Math.min(k, last) - first + 1 : 0;
  const futureStart = Math.max(first, Math.min(k, last));
  return { pastStart: first, pastCount, futureStart, futureCount: last - futureStart + 1 };
}

export interface PlanetFrame {
  /** Szenenposition des Planeten (Wurzel der Kugel) */
  position: Vec3;
  radiusKm: number;
  /** Detailstufe (isMoonDetailVisible) des Systems */
  detail: boolean;
}

/** Körper, deren vergrößerte Kugel eine Sonde verschlucken kann */
const PLANETS = bodies
  .filter((b) => b.type === 'planet' || b.type === 'dwarf')
  .map((b) => ({
    id: b.id,
    // Begegnungsgrenze Z_p wie in den Daten (ADR 0005): 30 Radien bzw. die größte Mond-Apoapsis
    limitAu: Math.max((30 * b.radiusKm) / AU_KM, ...bodies.filter((m) => m.parent === b.id).map((m) => m.orbit!.a[0] * (1 + m.orbit!.e[0]))),
  }));

/** Planet + Mondgesetz für den planetozentrischen Ort `rel` (AU) */
function localPosition(p: PlanetFrame, rel: Vec3, cfg: ScaleConfig, out: Vec3): Vec3 {
  sceneMoonOffset(rel, p.radiusKm, cfg, out);
  out[0] += p.position[0];
  out[1] += p.position[1];
  out[2] += p.position[2];
  return out;
}

/**
 * Ersatzort außerhalb einer vergrößerten Planetenkugel (M12.5): Richtung vom Planeten exakt, Abstand nach dem Mondgesetz,
 * gedeckelt bei `limitAu`. `q` = heliozentrischer Szenenort, `depth` = sein Abstand zur Mitte in Kugelradien (< 1):
 * ab der halben Tiefe gehen Abstand und Richtung in `q` am Kugelrand über, der Marker springt beim Austritt also nicht.
 */
function outsidePosition(p: PlanetFrame, rel: Vec3, q: Vec3, limitAu: number, depth: number, cfg: ScaleConfig, out: Vec3): Vec3 {
  const k = Math.min(1, limitAu / Math.hypot(rel[0], rel[1], rel[2]));
  sceneMoonOffset([rel[0] * k, rel[1] * k, rel[2] * k], p.radiusKm, cfg, out);
  const law = Math.hypot(out[0], out[1], out[2]);
  const w = Math.max(0, 2 * depth - 1) ** 2;
  const radius = sceneRadius(p.radiusKm, cfg);
  const dir: Vec3 = [out[0] / law, out[1] / law, out[2] / law];
  if (w > 0) for (let i = 0; i < 3; i++) dir[i] += ((q[i] - p.position[i]) / (depth * radius) - dir[i]) * w;
  const r = (law + (radius - law) * w) / Math.hypot(dir[0], dir[1], dir[2]);
  for (let i = 0; i < 3; i++) out[i] = p.position[i] + dir[i] * r;
  return out;
}

/**
 * Markerposition (Szene): in einer Begegnung mit sichtbarer Detailstufe Planet + Mondgesetz, sonst heliozentrisch über `toScene`;
 * `null` ohne Abdeckung. Läge die Sonde so in einer vergrößerten Planetenkugel (komprimiert, M12.5), steht sie außerhalb:
 * in der Begegnung am selben Ort wie mit Detailstufe, sonst nach `outsidePosition`.
 */
export function markerScenePosition(
  track: SpacecraftTrack,
  jd: number,
  cfg: ScaleConfig,
  planetAt: PlanetPosition,
  planet: (bodyId: string) => PlanetFrame | undefined,
  out: Vec3 = [0, 0, 0],
): Vec3 | null {
  const s = sampleTrack(track, jd);
  if (!s) return null;
  const encounter = isDisplayEncounter(track, s.section);
  if (encounter) {
    const p = planet(s.frame);
    if (p?.detail) return localPosition(p, s.r, cfg, out);
  }
  const h = spacecraftPosition(track, jd, planetAt);
  if (!h) return null;
  const q = toScene(h, cfg);
  for (const { id, limitAu } of PLANETS) {
    const p = planet(id);
    if (!p) continue;
    const depth = Math.hypot(q[0] - p.position[0], q[1] - p.position[1], q[2] - p.position[2]) / sceneRadius(p.radiusKm, cfg);
    if (depth >= 1) continue;
    if (encounter && s.frame === id) return localPosition(p, s.r, cfg, out);
    const c = planetAt(id, jd);
    return outsidePosition(p, [h[0] - c[0], h[1] - c[1], h[2] - c[2]], q, limitAu, depth, cfg, out);
  }
  out[0] = q[0];
  out[1] = q[1];
  out[2] = q[2];
  return out;
}

export async function loadSpacecraft(): Promise<{ entries: SpacecraftIndexEntry[]; tracks: SpacecraftTrack[] } | null> {
  try {
    const base = `${import.meta.env.BASE_URL}data/spacecraft/`;
    const res = await fetch(`${base}index.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const entries = ((await res.json()) as { spacecraft: SpacecraftIndexEntry[] }).spacecraft;
    const tracks = await Promise.all(
      entries.map(async (e) => {
        const r = await fetch(`${base}${e.id}.json`);
        if (!r.ok) throw new Error(`${e.id}: HTTP ${r.status}`);
        return (await r.json()) as SpacecraftTrack;
      }),
    );
    return { entries, tracks };
  } catch (err) {
    console.warn('Raumsonden nicht geladen', err);
    return null;
  }
}

export interface SpacecraftContext {
  jd: number;
  cfg: ScaleConfig;
  /** Zählt Maßstabsänderungen */
  scaleStamp: number;
  /** Anker der Linien (wie die Bahnlinien) */
  anchor: Vec3;
  planetAt: PlanetPosition;
  planet(bodyId: string): PlanetFrame | undefined;
  /** Sichtbarkeit der Sonde (Objektgruppen, ADR 0010) */
  shown(id: string): boolean;
  /** Spuren zeichnen (`orbits`); der Marker bleibt davon unberührt */
  tracks: boolean;
}

export interface SpacecraftObject {
  id: string;
  name: string;
  /** Marker (`Points`), trägt das Label */
  root: THREE.Points;
  label: CSS2DObject;
  /** jd liegt in der Abdeckung und die Sonde ist nicht ausgeblendet */
  active: boolean;
}

export interface SpacecraftScene {
  group: THREE.Group;
  crafts: SpacecraftObject[];
  update(ctx: SpacecraftContext): void;
}

interface LocalTrack {
  section: number;
  body: string;
  t: number[];
  au: Vec3[];
  pts: Vec3[];
  builtStamp: number;
  attr: THREE.BufferAttribute;
  past: THREE.Line;
  future: THREE.Line;
}

interface Craft {
  obj: SpacecraftObject;
  track: SpacecraftTrack;
  coverage: [number, number];
  times: number[];
  au: Vec3[];
  /** Vertex-Bereich je Abschnitt: Segmente j ∈ [segStart, segEnd) */
  sections: { segStart: number; segEnd: number }[];
  pts: Vec3[];
  builtStamp: number;
  anchor: Vec3;
  attr: THREE.BufferAttribute;
  past: THREE.LineSegments;
  future: THREE.LineSegments;
  hidden: boolean[];
  prefix: Int32Array;
  keptSegments: number;
  locals: LocalTrack[];
}

function lineMaterial(opacity: number): THREE.LineBasicMaterial {
  return new THREE.LineBasicMaterial({ color: TRACK_COLOR, transparent: true, opacity, depthWrite: false });
}

function buildIndex(craft: Craft): void {
  const n = craft.times.length;
  const idx: number[] = [];
  const prefix = new Int32Array(n + 1);
  const owner = new Int32Array(n - 1).fill(-1);
  craft.sections.forEach((s, k) => {
    for (let j = s.segStart; j < s.segEnd; j++) owner[j] = k;
  });
  let kept = 0;
  for (let j = 0; j < n - 1; j++) {
    prefix[j] = kept;
    if (!craft.hidden[owner[j]]) {
      idx.push(j, j + 1);
      kept++;
    }
  }
  prefix[n - 1] = kept;
  prefix[n] = kept;
  craft.prefix = prefix;
  craft.keptSegments = kept;
  const index = new THREE.BufferAttribute(new Uint32Array(idx), 1);
  craft.past.geometry.setIndex(index);
  craft.future.geometry.setIndex(index);
}

function createCraft(entry: CraftName, track: SpacecraftTrack, planetAt: PlanetPosition, group: THREE.Group): Craft {
  const times: number[] = [];
  const au: Vec3[] = [];
  const sections: Craft['sections'] = [];
  track.sections.forEach((sec, k) => {
    const sub = subdivideSection(sec);
    const skip = k > 0 ? 1 : 0; // der Grenzpunkt gehört schon zum vorigen Abschnitt
    const segStart = Math.max(0, times.length - 1);
    for (let i = skip; i < sub.t.length; i++) {
      times.push(sub.t[i]);
      au.push(spacecraftPosition(track, sub.t[i], planetAt) ?? sub.r[i]);
    }
    sections.push({ segStart, segEnd: times.length - 1 });
  });
  const attr = new THREE.BufferAttribute(new Float32Array(times.length * 3), 3);
  attr.setUsage(THREE.DynamicDrawUsage);
  const mk = (opacity: number): THREE.LineSegments => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', attr);
    const line = new THREE.LineSegments(geometry, lineMaterial(opacity));
    line.frustumCulled = false;
    group.add(line);
    return line;
  };
  const marker = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3)),
    new THREE.PointsMaterial({ color: MARKER_COLOR, size: MARKER_PX, sizeAttenuation: false }),
  );
  marker.frustumCulled = false;
  const div = document.createElement('div');
  div.className = 'label label-craft';
  div.textContent = entry.name;
  div.dataset.id = entry.id;
  const label = new CSS2DObject(div);
  marker.add(label);
  group.add(marker);
  const craft: Craft = {
    obj: { id: entry.id, name: entry.name, root: marker, label, active: false },
    track,
    coverage: trackCoverage(track),
    times,
    au,
    sections,
    pts: au.map(() => [0, 0, 0] as Vec3),
    builtStamp: -1,
    anchor: [NaN, NaN, NaN],
    attr,
    past: mk(OPACITY_PAST),
    future: mk(OPACITY_FUTURE),
    hidden: sections.map(() => false),
    prefix: new Int32Array(0),
    keptSegments: 0,
    locals: [],
  };
  buildIndex(craft);
  track.sections.forEach((sec, k) => {
    if (!isDisplayEncounter(track, k)) return;
    const sub = subdivideSection(sec);
    const lattr = new THREE.BufferAttribute(new Float32Array(sub.t.length * 3), 3);
    lattr.setUsage(THREE.DynamicDrawUsage);
    const mkLine = (opacity: number): THREE.Line => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', lattr);
      const line = new THREE.Line(geometry, lineMaterial(opacity));
      line.frustumCulled = false;
      line.visible = false;
      group.add(line);
      return line;
    };
    craft.locals.push({
      section: k,
      body: sec.frame,
      t: sub.t,
      au: sub.r,
      pts: sub.r.map(() => [0, 0, 0] as Vec3),
      builtStamp: -1,
      attr: lattr,
      past: mkLine(OPACITY_PAST),
      future: mkLine(OPACITY_FUTURE),
    });
  });
  return craft;
}

const markerPos: Vec3 = [0, 0, 0];

function updateCraft(craft: Craft, ctx: SpacecraftContext): void {
  const { obj, track, coverage } = craft;
  const { jd } = ctx;
  obj.active = jd >= coverage[0] && jd <= coverage[1] && ctx.shown(obj.id);
  obj.root.visible = obj.active;
  craft.past.visible = craft.future.visible = obj.active && ctx.tracks;
  for (const l of craft.locals) l.past.visible = l.future.visible = false;
  if (!obj.active) return;

  // Marker
  const p = markerScenePosition(track, jd, ctx.cfg, ctx.planetAt, ctx.planet, markerPos);
  if (p) obj.root.position.set(p[0], p[1], p[2]);
  if (!ctx.tracks) return;

  // Planetenlokale Spuren; ihr Begegnungsabschnitt verschwindet aus der heliozentrischen Spur
  let maskChanged = false;
  for (const l of craft.locals) {
    const planet = ctx.planet(l.body);
    const r = planet?.detail ? localRanges(l.t, jd) : null;
    const shown = !!r && r.pastCount + r.futureCount > 0;
    if (craft.hidden[l.section] !== shown) {
      craft.hidden[l.section] = shown;
      maskChanged = true;
    }
    if (!shown || !r || !planet) continue;
    if (l.builtStamp !== ctx.scaleStamp) {
      l.au.forEach((a, i) => sceneMoonOffset(a, planet.radiusKm, ctx.cfg, l.pts[i]));
      anchorPoints(l.pts, [0, 0, 0], l.attr.array as Float32Array);
      l.attr.needsUpdate = true;
      l.builtStamp = ctx.scaleStamp;
    }
    for (const line of [l.past, l.future]) line.position.set(...planet.position);
    l.past.visible = r.pastCount >= 2;
    l.future.visible = r.futureCount >= 2;
    l.past.geometry.setDrawRange(r.pastStart, r.pastCount);
    l.future.geometry.setDrawRange(r.futureStart, r.futureCount);
  }
  if (maskChanged) buildIndex(craft);

  // Heliozentrische Spur: neu abbilden bei Maßstabswechsel, neu verankern bei Ankerwechsel
  const stampChanged = craft.builtStamp !== ctx.scaleStamp;
  if (stampChanged) {
    craft.au.forEach((a, i) => {
      const q = toScene(a, ctx.cfg);
      craft.pts[i][0] = q[0];
      craft.pts[i][1] = q[1];
      craft.pts[i][2] = q[2];
    });
    craft.builtStamp = ctx.scaleStamp;
  }
  if (stampChanged || craft.anchor[0] !== ctx.anchor[0] || craft.anchor[1] !== ctx.anchor[1] || craft.anchor[2] !== ctx.anchor[2]) {
    anchorPoints(craft.pts, ctx.anchor, craft.attr.array as Float32Array);
    craft.attr.needsUpdate = true;
    craft.anchor = [ctx.anchor[0], ctx.anchor[1], ctx.anchor[2]];
  }
  craft.past.position.set(...ctx.anchor);
  craft.future.position.set(...ctx.anchor);
  const c = drawRangeIndex(craft.times, jd);
  const pastKept = craft.prefix[Math.max(0, c - 1)];
  craft.past.geometry.setDrawRange(0, 2 * pastKept);
  craft.future.geometry.setDrawRange(2 * pastKept, 2 * (craft.keptSegments - pastKept));
}

export function createSpacecraftScene(
  entries: readonly CraftName[],
  tracks: readonly SpacecraftTrack[],
  planetAt: PlanetPosition,
): SpacecraftScene {
  const group = new THREE.Group();
  const crafts = entries.map((e, i) => createCraft(e, tracks[i], planetAt, group));
  return {
    group,
    crafts: crafts.map((c) => c.obj),
    update(ctx) {
      for (const c of crafts) updateCraft(c, ctx);
    },
  };
}
