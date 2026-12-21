/** Prozedurale 3D-Punkte der Galaxie (ADR 0008, M11.3): rein, ohne Three.js. Modell, keine Messung. */

export type Rng = () => number;

/** Deterministischer Zufall, Ausgabe in [0, 1) */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DISC_SIGMA_Z_KPC = 0.3;
export const BAR_SIGMA_KPC: readonly [number, number, number] = [1.5, 0.6, 0.5];
export const BAR_ANGLE_DEG = 27;
export const BAR_COLOR: readonly [number, number, number] = [1, 0xd9 / 255, 0xa0 / 255];

export interface PointCloud {
  /** Szenekoordinaten (x, y, z), 3 Werte je Punkt */
  positions: Float32Array;
  /** sRGB 0..1, 3 Werte je Punkt */
  colors: Float32Array;
}

/** Standardnormalverteilt (Box–Muller) */
export function gaussian(rng: Rng): number {
  const u = 1 - rng(); // (0, 1]
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/** Scheibenpunkte ∝ Bildhelligkeit (Gewicht aus sRGB-kodierten Bytes, nicht linearisiert; Alpha ignoriert). `rgba`: w·h·4 Bytes (sRGB); `fit` bildet (Pixel x, Pixel y) im w×h-Raster auf die Szeneebene (x, y, z) ab.
 * Die Höhe (Szene-y) ist Gauß-verteilt (σ_z), die Farbe die Pixelfarbe. Ein Nullbild liefert keine Punkte. */
export function sampleDisk(
  rgba: Uint8ClampedArray | Uint8Array,
  w: number,
  h: number,
  n: number,
  rng: Rng,
  fit: (px: number, py: number) => [number, number, number],
): PointCloud {
  const cdf = new Float64Array(w * h);
  let total = 0;
  for (let i = 0; i < w * h; i++) {
    total += 0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2];
    cdf[i] = total;
  }
  if (total <= 0) return { positions: new Float32Array(0), colors: new Float32Array(0) };
  const positions = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    const r = rng() * total;
    let lo = 0;
    let hi = w * h - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid] > r) hi = mid;
      else lo = mid + 1;
    }
    const px = (lo % w) + rng();
    const py = Math.floor(lo / w) + rng();
    const [x, , z] = fit(px, py);
    positions[k * 3] = x;
    positions[k * 3 + 1] = gaussian(rng) * DISC_SIGMA_Z_KPC;
    positions[k * 3 + 2] = z;
    colors[k * 3] = rgba[lo * 4] / 255;
    colors[k * 3 + 1] = rgba[lo * 4 + 1] / 255;
    colors[k * 3 + 2] = rgba[lo * 4 + 2] / 255;
  }
  return { positions, colors };
}

/** Bulge/Balken: Gauß mit σ = (längs, quer, Höhe), galaktozentrisch. Längsachse um 27° gegen die Linie Sonne–GC (galaktisch x) gedreht,
 * das sonnennahe Ende (x < 0) liegt bei l > 0 (y > 0). Ausgabe in Szenekoordinaten (x, z, −y). */
export function sampleBar(n: number, rng: Rng): PointCloud {
  const a = (BAR_ANGLE_DEG * Math.PI) / 180;
  // Längsrichtung vom GC zum sonnennahen Ende: (−cos a, +sin a) in (x, y); Querrichtung senkrecht dazu
  const lx = -Math.cos(a);
  const ly = Math.sin(a);
  const positions = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    const along = gaussian(rng) * BAR_SIGMA_KPC[0];
    const across = gaussian(rng) * BAR_SIGMA_KPC[1];
    const up = gaussian(rng) * BAR_SIGMA_KPC[2];
    const x = along * lx - across * ly;
    const y = along * ly + across * lx;
    positions[k * 3] = x;
    positions[k * 3 + 1] = up;
    positions[k * 3 + 2] = -y;
    colors.set(BAR_COLOR, k * 3);
  }
  return { positions, colors };
}
