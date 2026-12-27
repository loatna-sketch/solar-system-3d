// Galaktische Koordinaten (ADR 0008, M11.1): rein, ohne Three.js.
import type { Vec3 } from './kepler';
import { equatorialToEcliptic } from './rotation';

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

/** Galaktisch (l, b, Grad) → ICRS: RA ∈ [0°, 360°) und Dec; Umkehrung von `equatorialToGalactic` (transponierte Matrix) */
export function galacticToEquatorial(lDeg: number, bDeg: number): { raDeg: number; decDeg: number } {
  const g = galacticCartesian(lDeg, bDeg, 1);
  const [x, y, z] = [0, 1, 2].map((i) => M[0][i] * g[0] + M[1][i] * g[1] + M[2][i] * g[2]);
  let raDeg = Math.atan2(y, x) / DEG;
  if (raDeg < 0) raDeg += 360;
  if (raDeg >= 360) raDeg = 0;
  return { raDeg, decDeg: Math.asin(Math.max(-1, Math.min(1, z))) / DEG };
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

/**
 * Bildachsen der galaktisch ausgerichteten Himmelstextur (ADR 0013, M15.6), ekliptikal J2000. Das Bild hat Süden oben
 * (l = 360° · (0,5 − u), b = 180° · (v − 0,5), v ab Bildoberkante) und wird mit `flipY = false` geladen; dann gilt für die
 * Abtastrichtung galaktisch (x, y, z) → Bildachsen (x, z, −y). Ergebnis: die Spalten der Drehmatrix Bild → Ekliptik.
 */
export function skyTextureAxes(): [Vec3, Vec3, Vec3] {
  // Zeilen von M sind die galaktischen Achsen in ICRS
  const [gx, gy, gz] = M.map(([x, y, z]) => equatorialToEcliptic([x, y, z]));
  return [gx, gz, [-gy[0], -gy[1], -gy[2]]];
}
