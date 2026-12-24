import * as THREE from 'three';

const DEG = Math.PI / 180;
/** Versatz der Kamera nach Süden beim Blick auf ein L2-Teleskop, damit die Erde unter dem Marker steht statt dahinter */
export const OUTWARD_TILT_DEG = 12;

export function easeInOutCubic(t: number): number {
  const x = Math.min(Math.max(t, 0), 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Kamera-Abstand, bei dem eine Kugel mit `radius` vollständig ins Bild passt – horizontal und vertikal.
 * Der Sichtkegel muss die Kugel tangential umschließen: d = r / sin(halber Öffnungswinkel).
 */
export function fitDistance(radius: number, fovYDeg: number, aspect: number, margin = 1.05): number {
  const halfV = (fovYDeg / 2) * DEG;
  const halfH = Math.atan(Math.tan(halfV) * aspect);
  return (radius * margin) / Math.sin(Math.min(halfV, halfH));
}

/** Betrachtungsabstand beim Fokussieren eines Körpers */
export function focusDistance(bodyRadius: number): number {
  return bodyRadius * 6;
}

/** Kleinster Zoom-Abstand zum fokussierten Körper */
export function minZoomDistance(bodyRadius: number): number {
  return bodyRadius * 1.5;
}

/**
 * Anflugrichtung (Ziel → Kamera) für L2-Teleskope (M14.3): von außen, Blick zurück zum Zentralkörper (und zur Sonne dahinter),
 * um `OUTWARD_TILT_DEG` nach Ekliptik-Süd versetzt.
 */
export function outwardViewDirection(target: THREE.Vector3, center: THREE.Vector3): THREE.Vector3 {
  const out = target.clone().sub(center).normalize();
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(out, -out.y).normalize();
  return out.multiplyScalar(Math.cos(OUTWARD_TILT_DEG * DEG)).addScaledVector(up, -Math.sin(OUTWARD_TILT_DEG * DEG));
}
