import * as THREE from 'three';
import { toScene, type ScaleConfig } from '../scale';
import { TAIL_MAX_AU, tailFade, tailLengthAu } from '../sim/comet';
import type { Vec3 } from '../sim/kepler';

/** Segmente des Kegels */
export const TAIL_SEGMENTS = 16;
/** Basisradius = 0,12 · Länge (ADR 0007) */
export const TAIL_BASE_RATIO = 0.12;
/** Deckkraft am Kern; an der Basis 0 */
export const TAIL_ALPHA = 0.55;

export interface TailPose {
  visible: boolean;
  /** Einheitsvektor der Achse (Szene), vom Kern weg */
  direction: Vec3;
  /** Länge der Achse in Szenen-Einheiten */
  length: number;
  /** Faktor `tailFade(r)` */
  opacity: number;
}

/**
 * Lage des Schweifs für einen Kometen bei heliozentrischer Position `p` (AU, ekliptikal): von der Sonne weg,
 * Achse = toScene(p + L·û) − toScene(p), damit stimmt die Länge in beiden Maßstäben zur Bahn (ADR 0007).
 * Ab 5 AU unsichtbar.
 */
export function tailPose(p: Vec3, tailAu1: number, cfg: ScaleConfig): TailPose {
  const r = Math.hypot(p[0], p[1], p[2]);
  if (r >= TAIL_MAX_AU || r === 0) return { visible: false, direction: [0, 1, 0], length: 0, opacity: 0 };
  const opacity = tailFade(r);
  const l = tailLengthAu(tailAu1, r) / r;
  const start = toScene(p, cfg);
  const end = toScene([p[0] * (1 + l), p[1] * (1 + l), p[2] * (1 + l)], cfg);
  const ax = end[0] - start[0];
  const ay = end[1] - start[1];
  const az = end[2] - start[2];
  const length = Math.hypot(ax, ay, az);
  if (length === 0 || opacity <= 0) return { visible: false, direction: [0, 1, 0], length: 0, opacity: 0 };
  return { visible: true, direction: [ax / length, ay / length, az / length], length, opacity };
}

/** Einheitskegel: Spitze im Ursprung, Achse +Z (Länge 1), Basisradius 0,12; Vertex-Alpha 0,55 an der Spitze → 0 an der Basis */
function tailGeometry(): THREE.BufferGeometry {
  const n = TAIL_SEGMENTS;
  const pos: number[] = [0, 0, 0];
  const col: number[] = [1, 1, 1, TAIL_ALPHA];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI;
    pos.push(TAIL_BASE_RATIO * Math.cos(a), TAIL_BASE_RATIO * Math.sin(a), 1);
    col.push(1, 1, 1, 0);
  }
  const index: number[] = [];
  for (let i = 0; i < n; i++) index.push(0, 1 + i, 1 + ((i + 1) % n));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(index);
  return g;
}

export interface CometTail {
  mesh: THREE.Mesh;
  /** `p`: heliozentrisch (AU); `anchor`: Szenenposition des Kerns; `visible`: Komet selbst sichtbar (nicht in der Sandbox) */
  update(p: Vec3, tailAu1: number, cfg: ScaleConfig, anchor: THREE.Vector3, visible: boolean): void;
}

const Z = new THREE.Vector3(0, 0, 1);
const dir = new THREE.Vector3();

/** Offener Kegel, additiv, nicht wählbar (ADR 0007). Ein Mesh je Komet. */
export function createCometTail(): CometTail {
  const material = new THREE.MeshBasicMaterial({
    color: 0xcfe8ff,
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(tailGeometry(), material);
  mesh.visible = false;
  mesh.frustumCulled = false; // Einheitsgeometrie, skaliert
  mesh.raycast = () => {}; // nicht wählbar
  return {
    mesh,
    update(p, tailAu1, cfg, anchor, visible) {
      const pose = visible ? tailPose(p, tailAu1, cfg) : null;
      if (!pose || !pose.visible) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      mesh.position.copy(anchor);
      mesh.quaternion.setFromUnitVectors(Z, dir.set(...pose.direction));
      mesh.scale.setScalar(pose.length);
      material.opacity = pose.opacity;
    },
  };
}
