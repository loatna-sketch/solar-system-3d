import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import type { BodyData, RingData } from '../data/bodies';
import { COMPRESSED, ringRadiusInBodyRadii, type ScaleConfig } from '../scale';
import type { Vec3 } from '../sim/kepler';
import { anchorPoints } from './orbitAnchor';
import type { TextureSource } from './textures';

/** HDR-Faktor der Sonne: hebt sie über die Bloom-Schwelle (1,0), Planeten bleiben darunter */
const SUN_HDR = 1.6;

export interface BodyObjects {
  /**
   * Position + Label; dreht sich nicht (Label bleibt „oben“).
   * root.scale = Radius in Szenen-Einheiten (ändert sich mit dem Maßstab), darunter alles in Körperradien.
   */
  root: THREE.Group;
  /** Kugel mit Orientierung/Eigenrotation; Ringe hängen daran */
  sphere: THREE.Mesh;
  /** Ringe (Kind der Kugel), falls vorhanden; Radien folgen dem Maßstab (setRingRadii) */
  rings?: THREE.Mesh;
  /** Für Picking: Kugel und ggf. Ringe, jeweils mit name = Körper-ID */
  pickables: THREE.Mesh[];
  /** Nur mit `deferTexture`: lädt die Körpertextur nach (einmal); bis dahin gilt die Grundfarbe (ADR 0004) */
  loadTexture?: () => void;
}

/** Grundfarbe geteilt durch ihre Rec.-709-Luma (linear): gleiche Helligkeit, Farbton der Grundfarbe; Grau → (1, 1, 1). Kanäle > 1 sind zulässig. */
export function tintColor(hex: string): THREE.Color {
  const c = new THREE.Color(hex);
  const luma = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return luma > 0 ? c.multiplyScalar(1 / luma) : c.setScalar(1);
}

function applyTexture(
  textures: TextureSource,
  file: string,
  material: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial,
  intensity = 1,
  tint?: THREE.Color,
): void {
  textures(file)
    .then((texture) => {
      material.map = texture;
      if (tint) material.color.copy(tint);
      else material.color.setScalar(intensity);
      material.visible = true;
      material.needsUpdate = true;
    })
    // Fallback: Grundfarbe bleibt (bzw. Ring bleibt unsichtbar)
    .catch((err) => console.warn(`Textur ${file} nicht geladen`, err));
}

export function createBody(body: BodyData, textures: TextureSource, opts: { deferTexture?: boolean } = {}): BodyObjects {
  const root = new THREE.Group();
  root.name = body.id;

  const isStar = body.type === 'star';
  const material = isStar
    ? new THREE.MeshBasicMaterial({ color: new THREE.Color(body.color).multiplyScalar(SUN_HDR) })
    : new THREE.MeshStandardMaterial({ color: body.color, roughness: 0.95, metalness: 0 });
  const load = body.texture ? () => applyTexture(textures, body.texture!, material, isStar ? SUN_HDR : 1, body.tintTexture ? tintColor(body.color) : undefined) : undefined;
  let loadTexture: (() => void) | undefined;
  if (load) {
    if (opts.deferTexture) {
      let started = false;
      loadTexture = () => {
        if (!started) {
          started = true;
          load();
        }
      };
    } else load();
  }

  const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), material);
  sphere.name = body.id; // Picking liefert die ID
  root.add(sphere);

  const pickables: THREE.Mesh[] = [sphere];
  let rings: THREE.Mesh | undefined;
  if (body.rings) {
    rings = createRings(body.rings, body.radiusKm, textures);
    rings.name = body.id; // Klick auf die Ringe wählt den Planeten
    sphere.add(rings);
    pickables.push(rings);
  }

  const div = document.createElement('div');
  div.className = 'label';
  div.textContent = body.name;
  div.dataset.id = body.id; // klickbar → Fokus (siehe main.ts)
  const label = new CSS2DObject(div);
  label.position.set(0, 1, 0); // über dem Körper; skaliert mit root
  root.add(label);

  return { root, sphere, rings, pickables, loadTexture };
}

/**
 * Ringe in der Äquatorebene (lokale XZ-Ebene der Kugel), in Körperradien nach Mondgesetz (scale.ts, ADR 0003).
 * Die Textur ist ein radialer Streifen → UV radial umrechnen: u = 0 innen, u = 1 außen.
 */
export function createRings(rings: RingData, bodyRadiusKm: number, textures: TextureSource, cfg: ScaleConfig = COMPRESSED): THREE.Mesh {
  const inner = ringRadiusInBodyRadii(rings.innerKm, bodyRadiusKm, cfg);
  const outer = ringRadiusInBodyRadii(rings.outerKm, bodyRadiusKm, cfg);
  const geometry = new THREE.RingGeometry(inner, outer, 128, 1);
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    uv.setXY(i, (r - inner) / (outer - inner), 0.5);
  }
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    roughness: 1,
    metalness: 0,
    visible: false, // erst mit Textur sichtbar – ohne Alpha wäre es eine Scheibe
  });
  applyTexture(textures, rings.texture, material);
  return new THREE.Mesh(geometry, material);
}

/**
 * Ringradien (in Körperradien) in-place ändern, z. B. beim Maßstabswechsel: die UVs bleiben gültig (radial, 0…1).
 * RingGeometry mit einem Ring von Segmenten: erste Hälfte der Vertices innen, zweite außen.
 */
export function setRingRadii(mesh: THREE.Mesh, inner: number, outer: number): void {
  const pos = mesh.geometry.attributes.position;
  const half = pos.count / 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r === 0) continue;
    const k = (i < half ? inner : outer) / r;
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
  }
  pos.needsUpdate = true;
  mesh.geometry.computeBoundingSphere(); // Picking (Raycast) und Frustum-Culling
}

function orbitGeometry(points: Vec3[], anchor: Vec3): THREE.BufferGeometry {
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(anchorPoints(points, anchor), 3));
}

/** Geschlossene Bahnlinie aus Szenen-Punkten; Vertices relativ zum Anker, `line.position = anchor` (siehe orbitAnchor.ts) */
export function createOrbitLine(points: Vec3[], anchor: Vec3 = [0, 0, 0]): THREE.LineLoop {
  const material = new THREE.LineBasicMaterial({ color: 0x5a6b8c, transparent: true, opacity: 0.45 });
  const line = new THREE.LineLoop(orbitGeometry(points, anchor), material);
  line.position.set(...anchor);
  return line;
}

/** Gleiche Punktzahl: Puffer in-place aktualisieren (läuft während des Maßstabswechsels jedes Frame) */
export function updateOrbitLine(line: THREE.LineLoop, points: Vec3[], anchor: Vec3 = [0, 0, 0]): void {
  line.position.set(...anchor);
  const position = line.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (position?.count === points.length) {
    anchorPoints(points, anchor, position.array as Float32Array);
    position.needsUpdate = true;
    line.geometry.computeBoundingSphere(); // für Frustum-Culling
    return;
  }
  line.geometry.dispose();
  line.geometry = orbitGeometry(points, anchor);
}
