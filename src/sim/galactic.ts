// Galaktische Koordinaten (ADR 0008, M11.1): rein, ohne Three.js.
import type { Vec3 } from './kepler';

/** Abstand Sonne – galaktisches Zentrum [pc] (GRAVITY 2018, 8,122 kpc) */
export const R0_PC = 8122;

/** ICRS-Einheitsvektor → galaktisch (IAU J2000 / Hipparcos, ESA 1997) */
const M: readonly (readonly [number, number, number])[] = [
  [-0.0548755604162154, -0.873437090234885, -0.4838350155487132],
  [0.4941094278755837, -0.4448296299600112, 0.746982244497219],
  [-0.8676661490190047, -0.1980763734312015, 0.4559837761750669],
];

const DEG = Math.PI / 180;

/** ICRS (RA/Dec, Grad) → galaktische Länge l ∈ [0°, 360°) und Breite b */
export function equatorialToGalactic(raDeg: number, decDeg: number): { lDeg: number; bDeg: number } {
  const a = raDeg * DEG;
  const d = decDeg * DEG;
  const v: Vec3 = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
  const x = M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2];
  const y = M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2];
  const z = M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2];
  let lDeg = Math.atan2(y, x) / DEG;
  if (lDeg < 0) lDeg += 360;
  if (lDeg >= 360) lDeg = 0;
  return { lDeg, bDeg: Math.asin(Math.max(-1, Math.min(1, z))) / DEG };
}

/** Heliozentrisch galaktisch: x zum GC, y nach l = 90° (Drehrichtung), z zum NGP; Einheit wie `dist` */
export function galacticCartesian(lDeg: number, bDeg: number, dist: number): Vec3 {
  const l = lDeg * DEG;
  const b = bDeg * DEG;
  return [dist * Math.cos(b) * Math.cos(l), dist * Math.cos(b) * Math.sin(l), dist * Math.sin(b)];
}

/** Heliozentrisch → galaktozentrisch [pc]: Sonne bei (−R0, 0, 0), ohne Sonnenhöhe z☉ */
export function galactocentric([x, y, z]: Vec3, r0Pc: number = R0_PC): Vec3 {
  return [x - r0Pc, y, z];
}
