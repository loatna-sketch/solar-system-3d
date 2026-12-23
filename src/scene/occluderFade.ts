// Freie Sicht auf die fokussierte Raumsonde (M12.5): Körper, die sie verdecken oder umschließen, werden halbtransparent.
import * as THREE from 'three';
import type { Sphere } from './occlusion';

export const FADED_OPACITY = 0.25;

const view = new THREE.Vector3();
const toCenter = new THREE.Vector3();

/**
 * Verstellt die Kugel die Sicht vom Auge auf das Ziel? Die Strecke Auge→Ziel kommt ihrer Mitte näher als
 * Radius + `margin` (halbe Modellgröße); das gilt auch, wenn Auge oder Ziel in der Kugel liegen.
 * Liegt die Kugel hinter dem Ziel, zählt der Rand nicht (die Sonde steht davor).
 */
export function hidesTarget(eye: THREE.Vector3, target: THREE.Vector3, margin: number, { center, radius }: Sphere): boolean {
  if (radius <= 0) return false;
  view.subVectors(target, eye);
  toCenter.subVectors(center, eye);
  const lengthSq = view.lengthSq();
  const t = lengthSq > 0 ? THREE.MathUtils.clamp(toCenter.dot(view) / lengthSq, 0, 1) : 0;
  return toCenter.addScaledVector(view, -t).length() < radius + (t < 1 ? margin : 0);
}

/** Deckkraft eines Körper-Meshes umschalten; `transparent` = Grundzustand des Materials (Ringe: true) */
export function setFaded(mesh: THREE.Mesh, faded: boolean, transparent = false): void {
  const material = mesh.material as THREE.Material;
  const opacity = faded ? FADED_OPACITY : 1;
  if (material.opacity === opacity) return;
  material.opacity = opacity;
  material.transparent = faded || transparent;
  material.depthWrite = !faded; // sonst verschluckt die vordere Fläche, was nach ihr gezeichnet wird
  material.needsUpdate = true;
}
