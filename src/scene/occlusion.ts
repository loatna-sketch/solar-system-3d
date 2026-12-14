import * as THREE from 'three';

export interface Sphere {
  center: THREE.Vector3;
  radius: number;
}

const toPoint = new THREE.Vector3();
const toCenter = new THREE.Vector3();

/**
 * Liegt eine der Kugeln zwischen Auge und Punkt? (Strahl-Kugel-Schnitt auf der Strecke Auge→Punkt)
 * Nötig, weil CSS2D-Labels nicht vom Tiefenpuffer verdeckt werden.
 */
export function isOccluded(eye: THREE.Vector3, point: THREE.Vector3, spheres: Iterable<Sphere>): boolean {
  toPoint.subVectors(point, eye);
  const length = toPoint.length();
  if (length === 0) return false;
  toPoint.divideScalar(length);

  for (const { center, radius } of spheres) {
    toCenter.subVectors(center, eye);
    const tClosest = toCenter.dot(toPoint);
    if (tClosest < 0) continue; // Kugel hinter dem Auge
    const d2 = toCenter.lengthSq() - tClosest * tClosest;
    if (d2 > radius * radius) continue; // Strahl verfehlt die Kugel
    const tEnter = tClosest - Math.sqrt(radius * radius - d2);
    if (tEnter > 0 && tEnter < length) return true;
  }
  return false;
}

/** Ringscheibe in der Äquatorebene: Mittelpunkt, Normale (Einheitsvektor), Radien in Szenen-Einheiten */
export interface RingDisc {
  center: THREE.Vector3;
  normal: THREE.Vector3;
  inner: number;
  outer: number;
  /** Nur mit geladener Textur „fest“ (ADR 0004); fehlt = fest */
  solid?: boolean;
}

const ringHit = new THREE.Vector3();

/**
 * Schneidet die Strecke Auge→Punkt eine Ringscheibe (Strahl-Ebene-Schnitt, inner ≤ r ≤ outer)?
 * Strahl parallel zur Ebene (|n·d| < 1e-9) → nicht verdeckt. Lücken der Textur werden ignoriert (ADR 0004).
 */
export function isOccludedByRing(eye: THREE.Vector3, point: THREE.Vector3, rings: Iterable<RingDisc>): boolean {
  toPoint.subVectors(point, eye);
  const length = toPoint.length();
  if (length === 0) return false;
  toPoint.divideScalar(length);

  for (const { center, normal, inner, outer, solid } of rings) {
    if (solid === false) continue;
    const denom = normal.dot(toPoint);
    if (Math.abs(denom) < 1e-9) continue;
    toCenter.subVectors(center, eye);
    const t = toCenter.dot(normal) / denom;
    if (t <= 0 || t >= length) continue;
    ringHit.copy(toPoint).multiplyScalar(t).add(eye).sub(center);
    const r = ringHit.length(); // Treffer liegt in der Ebene → Abstand zum Mittelpunkt = Ringradius
    if (r >= inner && r <= outer) return true;
  }
  return false;
}
