import { R0_PC } from '../sim/galactic';

/** Einpassung der Spitzer-Illustration ssc2008-10a (PIA10748, auf 2048 × 2048 skaliert) in galaktozentrische Koordinaten (ADR 0008).
 * Gemessen im 5600-px-Original (Faktor 2048/5600): Sonne = Mittelpunkt des „Sun“-Kreises der beschrifteten Fassung (PIA10748_fig1,
 * Differenzbild zur unbeschrifteten), galaktisches Zentrum = Schwerpunkt des hellen Kerns (Original (2808, 2792)). */
export const IMAGE_SIZE = 2048;
export const SUN_PIXEL: readonly [number, number] = [1023.9, 1415.7];
export const GC_PIXEL: readonly [number, number] = [1026.9, 1021.1];

export const R0_KPC = R0_PC / 1000;

const dx = GC_PIXEL[0] - SUN_PIXEL[0];
const dy = GC_PIXEL[1] - SUN_PIXEL[1];
const sunGcPx = Math.hypot(dx, dy);
/** Pixel pro kpc: |Sonne − GC| im Bild entspricht R0 */
export const PIXELS_PER_KPC = sunGcPx / R0_KPC;
// Einheitsvektoren im Bild (y nach unten): u von der Sonne zum GC (galaktisch +x), v nach „links“ (l = 90°, galaktisch +y; keine Spiegelung)
const ux = dx / sunGcPx;
const uy = dy / sunGcPx;
const vx = uy;
const vy = -ux;

/** Bildpixel → galaktozentrisch galaktische Ebene (x zum GC, y nach l = 90°) in kpc; GC = (0, 0), Sonne = (−R0, 0) */
export function pixelToGalactocentric(px: number, py: number): { x: number; y: number } {
  const ex = px - GC_PIXEL[0];
  const ey = py - GC_PIXEL[1];
  return { x: (ex * ux + ey * uy) / PIXELS_PER_KPC, y: (ex * vx + ey * vy) / PIXELS_PER_KPC };
}

/** Bildpixel → Szene (x, 0, −y), wie `toSceneDirection`; 1 Einheit = 1 kpc */
export function pixelToScene(px: number, py: number): [number, number, number] {
  const { x, y } = pixelToGalactocentric(px, py);
  return [x, 0, -y];
}

/** Ecken der Bildscheibe in Szenekoordinaten: [oben-links, oben-rechts, unten-rechts, unten-links] */
export function discCorners(): [number, number, number][] {
  const s = IMAGE_SIZE;
  return [pixelToScene(0, 0), pixelToScene(s, 0), pixelToScene(s, s), pixelToScene(0, s)];
}

/** UVs passend zu `discCorners()` (Textur-v nach oben, Bildpixel y nach unten) */
export const DISC_UVS: readonly number[] = [0, 1, 1, 1, 1, 0, 0, 0];
