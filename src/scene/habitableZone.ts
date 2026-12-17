import * as THREE from 'three';
import { sceneDistance, type ScaleConfig } from '../scale';
import { setRingRadii } from './createBody';

const SEGMENTS = 128;

/** Habitable Zone als flacher Ring in der Bezugsebene (Szenen-xz), Radien in AU; nicht wählbar (ADR 0006) */
export function createHabitableZone(innerAu: number, outerAu: number, cfg: ScaleConfig): THREE.Mesh {
  const geometry = new THREE.RingGeometry(1, 2, SEGMENTS, 1);
  geometry.rotateX(-Math.PI / 2); // in die Bezugsebene (xz); setRingRadii arbeitet auf x/z
  const material = new THREE.MeshBasicMaterial({ color: '#3fa36b', transparent: true, opacity: 0.15, side: THREE.DoubleSide, depthWrite: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'habitable-zone';
  mesh.renderOrder = -1; // vor den transparenten Bahnlinien zeichnen
  mesh.raycast = () => {};
  updateHabitableZone(mesh, innerAu, outerAu, cfg);
  return mesh;
}

/** Radien für den aktuellen Maßstab neu setzen (bei Maßstabswechsel und im Übergang) */
export function updateHabitableZone(mesh: THREE.Mesh, innerAu: number, outerAu: number, cfg: ScaleConfig): void {
  setRingRadii(mesh, sceneDistance(innerAu, cfg), sceneDistance(outerAu, cfg));
}
