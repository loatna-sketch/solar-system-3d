// Tageslicht (ADR 0013, M16.8): rein, ohne Three.js. Farben sRGB, je Kanal 0…1; Höhen geometrisch in Grad.
import type { Vec3 } from '../sim/kepler';

const DEG = Math.PI / 180;

// Stellschrauben (Look-Card M16.8): [Sonnenhöhe, Zenit, Horizont, Grenzhelligkeit], absteigend; dazwischen linear, außen geklemmt
export const DAYLIGHT_STOPS: readonly (readonly [number, string, string, number])[] = [
  [10, '#3d7cc9', '#a9cdee', -4.5],
  [0, '#2b4a7a', '#f0a868', -4.5],
  [-6, '#10203f', '#6b4a55', 1],
  [-12, '#060c1c', '#141c33', 4],
  [-18, '#02040a', '#05070d', 6.5],
];
/** Verlauf Horizont → Zenit: Anteil sin(Höhe)^x; kleiner = das Horizontleuchten bleibt schmaler */
export const GRADIENT_EXPONENT = 0.5;
/** Breite des Übergangs an der Grenzhelligkeit in mag */
export const FADE_MAG = 1;
/** Linien und Milchstraße: unsichtbar bis zu dieser Sonnenhöhe, voll ab der nächsten */
const NIGHT_SKY_FROM_DEG = -12;
const NIGHT_SKY_FULL_DEG = -18;

export interface Daylight {
  zenith: Vec3;
  horizon: Vec3;
  /** schwächere Sterne und Planeten verschwinden */
  limitMag: number;
  /** 0…1: Deckkraft von Sternbildern und Milchstraße */
  nightSky: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const rgb = (hex: string): Vec3 => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Vec3;
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => a.map((c, i) => c + t * (b[i] - c)) as Vec3;

/** `atmosphere = false`: die Nachtwerte, unabhängig von der Sonne */
export function daylightAt(sunAltitudeDeg: number, atmosphere = true): Daylight {
  const last = DAYLIGHT_STOPS.length - 1;
  const h = atmosphere ? Math.min(DAYLIGHT_STOPS[0][0], Math.max(DAYLIGHT_STOPS[last][0], sunAltitudeDeg)) : DAYLIGHT_STOPS[last][0];
  const next = Math.max(1, DAYLIGHT_STOPS.findIndex(([stop]) => h >= stop));
  const [[from, zenithA, horizonA, magA], [to, zenithB, horizonB, magB]] = [DAYLIGHT_STOPS[next - 1], DAYLIGHT_STOPS[next]];
  const t = (from - h) / (from - to);
  return {
    zenith: mix(rgb(zenithA), rgb(zenithB), t),
    horizon: mix(rgb(horizonA), rgb(horizonB), t),
    limitMag: magA + t * (magB - magA),
    nightSky: clamp01((NIGHT_SKY_FROM_DEG - h) / (NIGHT_SKY_FROM_DEG - NIGHT_SKY_FULL_DEG)),
  };
}

/** Himmelsfarbe in der Höhe `altitudeDeg` über dem Horizont */
export function skyColorAt({ zenith, horizon }: Daylight, altitudeDeg: number): Vec3 {
  return mix(horizon, zenith, Math.max(0, Math.sin(altitudeDeg * DEG)) ** GRADIENT_EXPONENT);
}

/** 1 bis zur Grenzhelligkeit, dann über `FADE_MAG` auf 0 (dieselbe Formel wie im Stern-Shader) */
export function starVisibility(mag: number, limitMag: number): number {
  return clamp01((limitMag + FADE_MAG - mag) / FADE_MAG);
}
