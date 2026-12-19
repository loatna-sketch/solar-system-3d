import type { CometData, OrbitalElements } from '../data/bodies';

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
