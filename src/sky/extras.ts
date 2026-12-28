// Zusatzbeschriftung im Himmel (ADR 0013, M16.10): Ekliptik und Deep-Sky-Objekte; rein, ohne Three.js. Richtungen äquatorial J2000.
import type { Vec3 } from '../sim/kepler';
import { OBLIQUITY_J2000_DEG } from '../sim/rotation';

// Stellschrauben (Look-Card M16.10); die Objektauswahl steht in scripts/build-sky.mjs
export const ECLIPTIC_OPACITY = 0.2;
export const DSO_SYMBOL_PX = 9;
/** Das Ekliptik-Label hält so viel Abstand zu Sonne, Mond und Planeten, die auf der Linie stehen; hineingezoomt anteilig weniger */
const LABEL_CLEARANCE_DEG = 6;
const LABEL_CLEARANCE_OF_FOV = 0.1;
/** und so viel zum Horizont */
const LABEL_MIN_ALTITUDE_DEG = 3;

const DEG = Math.PI / 180;

/** `public/data/sky/extras.json` (scripts/build-sky.mjs) */
export interface ExtrasCatalog {
  /** [RA, Dec (J2000, Grad), mag, deutscher Name] */
  dsos: [number, number, number, string][];
}

export async function loadExtras(): Promise<ExtrasCatalog> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/sky/extras.json`);
  if (!response.ok) throw new Error(`extras.json: ${response.status}`);
  return (await response.json()) as ExtrasCatalog;
}

/** Punkt der Ekliptik J2000 bei der ekliptikalen Länge λ, äquatorial */
export function eclipticDirection(lonDeg: number): Vec3 {
  const l = lonDeg * DEG;
  const e = OBLIQUITY_J2000_DEG * DEG;
  return [Math.cos(l), Math.sin(l) * Math.cos(e), Math.sin(l) * Math.sin(e)];
}

/** Ganzer Großkreis als Strecken (je zwei Einheitsvektoren) für `THREE.LineSegments` */
export function eclipticSegments(stepDeg = 2): Float32Array {
  const position: number[] = [];
  for (let lon = 0; lon < 360; lon += stepDeg) position.push(...eclipticDirection(lon), ...eclipticDirection(lon + stepDeg));
  return new Float32Array(position);
}

const SAMPLES = Array.from({ length: 360 }, (_, i) => eclipticDirection(i));
const ECLIPTIC_POLE: Vec3 = [0, -Math.sin(OBLIQUITY_J2000_DEG * DEG), Math.cos(OBLIQUITY_J2000_DEG * DEG)];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Ort des einen Labels: der Punkt der Linie, der der Blickmitte am nächsten ist, über dem Horizont und frei von Körpern.
 * So wandert das Label beim Umsehen mit. `view`, `up`, `avoid`: äquatoriale Einheitsvektoren; `fovDeg`: Bildwinkel; `null` = kein Platz.
 */
export function eclipticLabelDirection(view: Vec3, up: Vec3, avoid: readonly Vec3[], fovDeg: number): Vec3 | null {
  const clearance = Math.min(LABEL_CLEARANCE_DEG, LABEL_CLEARANCE_OF_FOV * fovDeg);
  const [minUp, maxNear] = [Math.sin(LABEL_MIN_ALTITUDE_DEG * DEG), Math.cos(clearance * DEG)];
  const free = (p: Vec3) => dot(p, up) >= minUp && avoid.every((a) => dot(p, a) < maxNear);
  // exakt nächster Punkt (Blickrichtung in die Ekliptikebene projiziert): das Raster allein spränge hineingezoomt sichtbar
  const off = dot(view, ECLIPTIC_POLE);
  const [x, y, z] = view.map((c, i) => c - off * ECLIPTIC_POLE[i]);
  const length = Math.hypot(x, y, z);
  const nearest: Vec3 = [x / length, y / length, z / length];
  if (length > 1e-6 && free(nearest)) return nearest;
  let best: Vec3 | null = null;
  for (const p of SAMPLES) {
    if ((!best || dot(p, view) > dot(best, view)) && free(p)) best = p;
  }
  return best;
}
