// Sterne und Milchstraße (ADR 0013, M16.5): rein, ohne Three.js. Richtungen äquatorial J2000.
import type { Vec3 } from '../sim/kepler';
import { galacticCartesian, galacticToEquatorial } from '../sim/galactic';

// Stellschrauben (Look-Card M16.5)
const SIZE_MIN_PX = 1.5;
const SIZE_ZERO_PX = 6.5;
const SIZE_PER_MAG_PX = 1.1;
const PLANET_MIN_PX = 3;
const OPAQUE_UP_TO_MAG = 3;
export const FAINTEST_MAG = 6;
const FAINTEST_OPACITY = 0.5;
export const MILKY_WAY_OPACITY = 0.7;
/** wie in scripts/build-sky.mjs; an diesem Namen hängen Vorrang und Schalter (M16.10) */
export const POLARIS_NAME = 'Polarstern';

/** Farbe nach B−V: Stützstellen, dazwischen linear, außerhalb geklemmt */
const COLOR_STOPS: readonly (readonly [number, string])[] = [
  [-0.3, '#aabfff'],
  [0, '#cad7ff'],
  [0.6, '#fff4ea'],
  [1.2, '#ffd2a1'],
  [1.8, '#ffb56c'],
];

/** Absolute Helligkeit H der Planeten (ohne Phase) */
const PLANET_H: Record<string, number> = {
  mercury: -0.4,
  venus: -4.4,
  mars: -1.5,
  jupiter: -9.4,
  saturn: -8.9,
  uranus: -7.2,
  neptune: -6.9,
};

/** `public/data/sky/stars.json` (scripts/build-sky.mjs) */
export interface StarCatalog {
  /** je Stern RA, Dec (Grad), mag, B−V */
  stars: number[];
  /** [Stern-Index, Name] für Sterne ≤ 2 mag */
  names: [number, string][];
}

/** Durchmesser in CSS-Pixeln */
export function starSizePx(mag: number): number {
  return Math.max(SIZE_MIN_PX, SIZE_ZERO_PX - SIZE_PER_MAG_PX * mag);
}

export function starOpacity(mag: number): number {
  const t = Math.min(1, Math.max(0, (mag - OPAQUE_UP_TO_MAG) / (FAINTEST_MAG - OPAQUE_UP_TO_MAG)));
  return 1 - t * (1 - FAINTEST_OPACITY);
}

/** sRGB, je Kanal 0…1 */
export function starColor(bv: number): Vec3 {
  const rgb = (hex: string): Vec3 => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Vec3;
  const next = COLOR_STOPS.findIndex(([stop]) => bv <= stop);
  if (next === 0) return rgb(COLOR_STOPS[0][1]);
  if (next < 0) return rgb(COLOR_STOPS[COLOR_STOPS.length - 1][1]);
  const [[from, a], [to, b]] = [COLOR_STOPS[next - 1], COLOR_STOPS[next]];
  const t = (bv - from) / (to - from);
  const [low, high] = [rgb(a), rgb(b)];
  return low.map((c, i) => c + t * (high[i] - c)) as Vec3;
}

/** m = H + 5 · log10(r · Δ); `undefined` für Sonne und Mond */
export function planetMagnitude(id: string, sunDistanceAu: number, distanceAu: number): number | undefined {
  const h = PLANET_H[id];
  return h === undefined ? undefined : h + 5 * Math.log10(sunDistanceAu * distanceAu);
}

/** Phasenterm (Astronomical Almanac), Koeffizienten für i, i², i³ mit dem Phasenwinkel i in Grad; außen spielt er keine Rolle */
const PHASE_TERMS: Record<string, readonly [number, number, number]> = {
  mercury: [0.038, -0.000273, 0.000002],
  venus: [0.0009, 0.000239, -0.00000065],
};

/**
 * Helligkeit für die Grenzhelligkeit (M16.8), bei Merkur und Venus mit Phase: ohne sie stünde Venus nahe der unteren
 * Konjunktion mit −7,9 mag statt ≈ −4 am Taghimmel. Die Punktgröße bleibt ohne Phase (M16.5).
 */
export function visualMagnitude(id: string, sunDistanceAu: number, distanceAu: number, earthSunDistanceAu: number): number | undefined {
  const mag = planetMagnitude(id, sunDistanceAu, distanceAu);
  const terms = PHASE_TERMS[id];
  if (mag === undefined || !terms) return mag;
  const cos = (sunDistanceAu ** 2 + distanceAu ** 2 - earthSunDistanceAu ** 2) / (2 * sunDistanceAu * distanceAu);
  const i = (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
  return mag + terms[0] * i + terms[1] * i ** 2 + terms[2] * i ** 3;
}

export function planetSizePx(id: string, sunDistanceAu: number, distanceAu: number): number | undefined {
  const mag = planetMagnitude(id, sunDistanceAu, distanceAu);
  return mag === undefined ? undefined : Math.max(PLANET_MIN_PX, starSizePx(mag));
}

/** RA/Dec (J2000, Grad) → Einheitsvektor äquatorial */
export function equatorialDirection(raDeg: number, decDeg: number): Vec3 {
  return galacticCartesian(raDeg, decDeg, 1); // dieselbe Kugelkoordinaten-Formel
}

export interface StarBuffers {
  position: Float32Array;
  color: Float32Array;
  sizePx: Float32Array;
  opacity: Float32Array;
  /** für die Grenzhelligkeit (M16.8) */
  mag: Float32Array;
}

export function starBuffers({ stars }: StarCatalog): StarBuffers {
  const count = stars.length / 4;
  const buffers = {
    position: new Float32Array(count * 3),
    color: new Float32Array(count * 3),
    sizePx: new Float32Array(count),
    opacity: new Float32Array(count),
    mag: new Float32Array(count),
  };
  for (let i = 0; i < count; i++) {
    const [ra, dec, mag, bv] = stars.slice(4 * i, 4 * i + 4);
    buffers.position.set(equatorialDirection(ra, dec), 3 * i);
    buffers.color.set(starColor(bv), 3 * i);
    buffers.sizePx[i] = starSizePx(mag);
    buffers.opacity[i] = starOpacity(mag);
    buffers.mag[i] = mag;
  }
  return buffers;
}

export async function loadStars(): Promise<StarCatalog> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/sky/stars.json`);
  if (!response.ok) throw new Error(`stars.json: ${response.status}`);
  return (await response.json()) as StarCatalog;
}

/**
 * Kugelnetz der Milchstraße (Einheitskugel, äquatorial J2000). `uv` zählt ab der Bildoberkante (Textur mit `flipY = false`);
 * das Bild ist galaktisch, Süden oben: l = 360° · (0,5 − u), b = 180° · (v − 0,5). So stimmt die Spiegelung ohne Sonderfall.
 */
export function milkyWayMesh(columns: number, rows: number): { position: Float32Array; uv: Float32Array; index: number[] } {
  const position = new Float32Array((columns + 1) * (rows + 1) * 3);
  const uv = new Float32Array((columns + 1) * (rows + 1) * 2);
  const index: number[] = [];
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const [u, v] = [column / columns, row / rows];
      const { raDeg, decDeg } = galacticToEquatorial(360 * (0.5 - u), 180 * (v - 0.5));
      const i = row * (columns + 1) + column;
      position.set(equatorialDirection(raDeg, decDeg), 3 * i);
      uv.set([u, v], 2 * i);
      if (row < rows && column < columns) {
        const below = i + columns + 1;
        index.push(i, below, i + 1, i + 1, below, below + 1);
      }
    }
  }
  return { position, uv, index };
}
