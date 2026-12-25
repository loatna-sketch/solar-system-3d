import type { CometData, OrbitalElements } from '../data/bodies';
import type { Vec3 } from './kepler';

/** Mittlere Bewegung in °/Tag bei a = 1 AU (Gaußsche Konstante) */
const K_DEG = 0.9856076686;
const J2000 = 2451545.0;

/** Oskulierende Ellipse zum Perihel → Kepler-Elemente für `heliocentricPosition` (feste Bahn, keine Säkularraten; ADR 0007) */
export function cometOrbit(c: Pick<CometData, 'q' | 'e' | 'i' | 'node' | 'peri' | 'tpJd'>): OrbitalElements {
  const a = c.q / (1 - c.e);
  const longPeri = c.node + c.peri;
  const n = K_DEG / a ** 1.5;
  return {
    a: [a, 0],
    e: [c.e, 0],
    I: [c.i, 0],
    L: [longPeri + n * (J2000 - c.tpJd), n * 36525],
    longPeri: [longPeri, 0],
    longNode: [c.node, 0],
  };
}

/** Schweiflänge in AU bei Sonnenabstand r (AU): tailAu1 / max(r, 0,3)² */
export function tailLengthAu(tailAu1: number, r: number): number {
  return tailAu1 / Math.max(r, 0.3) ** 2;
}

/** Ab diesem Sonnenabstand (AU) gibt es keinen Schweif mehr */
export const TAIL_MAX_AU = 5;

/** Deckkraftfaktor des Schweifs: 1 bis 3 AU, glatt auf 0 bei 5 AU */
export function tailFade(r: number): number {
  const t = Math.min(1, Math.max(0, (r - 3) / 2));
  return 1 - t * t * (3 - 2 * t);
}

/*
 * Zwei Schweife und Koma (ADR 0007, M10.8). Näherungen für die Darstellung, keine Photometrie.
 */

/** Krümmungsparameter des Staubschweifs; der Ionenschweif hat β = 0 (gerade) */
export const DUST_BETA = 0.8;
/** Staubschweif ist kürzer als der Ionenschweif */
export const DUST_LENGTH_RATIO = 0.75;
/** Abfall der Helligkeit entlang des Schweifs */
export const TAIL_DECAY = 3;
/** Koma-Radius als Anteil der Ionenschweiflänge (für die Sichtbarkeit stark überhöht) */
export const COMA_RATIO = 0.07;

/** Größter Rückstand am Ende als Anteil der Länge: hält lange Schweife nahe am Perihel (NEOWISE) in Form */
export const DUST_MAX_BEND = 0.5;

/** Krümmung κ (1/AU) der Staubschweif-Achse: ∝ β, näher an der Sonne stärker, gedeckelt auf κ·L ≤ `DUST_MAX_BEND` */
export function dustCurvature(beta: number, r: number, length: number): number {
  return Math.min(beta / Math.max(r, 0.3), DUST_MAX_BEND / length);
}

/**
 * Achse des Staubschweifs als Näherung der Syndynen: û·s − v̂·κ·s², s ∈ [0, L].
 * `p`: heliozentrische Position (AU), `v`: Bewegungsrichtung (Länge beliebig); v̂ ist ihr Anteil senkrecht zu û,
 * damit bleibt die Projektion auf û gleich s. Liefert `segments + 1` Versätze vom Kern (AU) in `out`; β = 0 ist gerade.
 */
export function dustTailCurve(p: Vec3, v: Vec3, length: number, beta: number, segments = 32, out: Vec3[] = []): Vec3[] {
  const r = Math.hypot(p[0], p[1], p[2]);
  const ux = p[0] / r;
  const uy = p[1] / r;
  const uz = p[2] / r;
  const radial = v[0] * ux + v[1] * uy + v[2] * uz;
  let tx = v[0] - radial * ux;
  let ty = v[1] - radial * uy;
  let tz = v[2] - radial * uz;
  const t = Math.hypot(tx, ty, tz);
  // v ∥ p: nur Rundungsrest, keine Richtung
  const k = t > 1e-9 * Math.hypot(v[0], v[1], v[2]) ? dustCurvature(beta, r, length) / t : 0;
  tx *= k;
  ty *= k;
  tz *= k;
  for (let i = 0; i <= segments; i++) {
    const s = (length * i) / segments;
    const q = (out[i] ??= [0, 0, 0]);
    q[0] = ux * s - tx * s * s;
    q[1] = uy * s - ty * s * s;
    q[2] = uz * s - tz * s * s;
  }
  out.length = segments + 1;
  return out;
}

/** Helligkeit entlang des Schweifs, t ∈ [0, 1]: exponentiell von 1 am Kern auf 0 am Ende */
export function tailProfile(t: number): number {
  const end = Math.exp(-TAIL_DECAY);
  return (Math.exp(-TAIL_DECAY * Math.min(1, Math.max(0, t))) - end) / (1 - end);
}

/** Halbe Breite des Ionenschweifs bei t als Anteil seiner Länge: schmal */
export function ionHalfWidth(t: number): number {
  return 0.006 + 0.02 * t;
}

/** Halbe Breite des Staubschweifs bei t als Anteil seiner Länge: Fächer, der mit der Länge (AU) breiter wird */
export function dustHalfWidth(t: number, lengthAu: number): number {
  return 0.015 + (0.09 + 0.12 * Math.min(1, lengthAu / 0.5)) * t ** 0.8;
}

/** Koma-Radius (AU) bei Sonnenabstand r: wächst mit der Sonnennähe wie der Schweif */
export function comaRadiusAu(tailAu1: number, r: number): number {
  return COMA_RATIO * tailLengthAu(tailAu1, r);
}
