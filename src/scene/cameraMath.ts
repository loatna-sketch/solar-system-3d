const DEG = Math.PI / 180;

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

/** Punkt/Vektor ohne Three.js (THREE.Vector3 passt strukturell) */
export interface Point {
  x: number;
  y: number;
  z: number;
}

export interface ViewSphere {
  center: Point;
  radius: number;
}

/** Abstand, den eine freigedrehte Sicht vom Planetenrand hält, damit die Sonde nicht am Rand klebt (ADR 0009, M12.5) */
export const VIEW_CLEARANCE_RAD = 10 * DEG;
const ANGLE_EPS = 1e-9;
const MAX_PASSES = 4;

const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y + a.z * b.z;
const scaled = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const plus = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const unit = (a: Point): Point => scaled(a, 1 / Math.sqrt(dot(a, a)));

/**
 * Stört `sphere` die Sicht von der Kamera (`target + direction · distance`, `direction` normiert) auf `target`?
 * Ohne `clearance`: Die Strecke schneidet die Kugel (auch: Kamera oder Ziel in der Kugel).
 * Mit `clearance` (rad): zusätzlich, wenn die Kugel in Reichweite näher als dieser Winkel neben dem Ziel erscheint.
 */
export function viewBlocked(target: Point, direction: Point, distance: number, sphere: ViewSphere, clearance = 0): boolean {
  const toCenter = minus(sphere.center, target);
  const h = Math.sqrt(dot(toCenter, toCenter));
  if (sphere.radius <= 0) return false;
  if (h <= sphere.radius) return true;
  if (clearance > 0) {
    const angle = Math.acos(Math.min(Math.max(dot(direction, toCenter) / h, -1), 1));
    return h - sphere.radius < distance && angle < Math.asin(sphere.radius / h) + clearance - ANGLE_EPS;
  }
  const t = Math.min(Math.max(dot(direction, toCenter), 0), distance);
  const closest = minus(toCenter, scaled(direction, t));
  return dot(closest, closest) < sphere.radius * sphere.radius;
}

/**
 * Richtung Ziel → Kamera mit freier Sicht: `preferred` (normiert), solange keine Kugel stört (`trigger` wie
 * `clearance` in `viewBlocked`). Sonst wird von der Kugel weg gedreht, in der Ebene von `preferred` und Kugelmitte,
 * nur so weit, dass der Rand VIEW_CLEARANCE_RAD neben dem Ziel liegt. Liegt das Ziel selbst in einer Kugel oder
 * bleibt die Sicht nach mehreren Kugeln verstellt, gilt „von der Kugelmitte weg“. Der Abstand ändert sich nie.
 */
export function clearViewDirection(
  target: Point,
  preferred: Point,
  distance: number,
  spheres: readonly ViewSphere[],
  trigger = 0,
): Point {
  let direction = preferred;
  let outward: Point | null = null;
  for (let pass = 0; pass <= MAX_PASSES; pass++) {
    const sphere = spheres.find((s) => viewBlocked(target, direction, distance, s, trigger));
    if (!sphere) return direction;
    const toCenter = minus(sphere.center, target);
    const h = Math.sqrt(dot(toCenter, toCenter));
    if (h === 0) return preferred;
    const m = scaled(toCenter, 1 / h);
    outward ??= scaled(m, -1);
    if (h <= sphere.radius) return scaled(m, -1);
    let side = minus(direction, scaled(m, dot(direction, m)));
    if (dot(side, side) < 1e-18) {
      // Kamera genau hinter der Kugelmitte: beliebige, aber feste Seite (nach Norden, sonst +X)
      const up = Math.abs(m.y) < 0.99 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
      side = minus(up, scaled(m, dot(up, m)));
    }
    const angle = Math.min(Math.asin(sphere.radius / h) + VIEW_CLEARANCE_RAD, Math.PI);
    direction = plus(scaled(m, Math.cos(angle)), scaled(unit(side), Math.sin(angle)));
  }
  return outward ?? direction;
}
