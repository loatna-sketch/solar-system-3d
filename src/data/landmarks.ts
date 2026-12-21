import raw from './landmarks.json';

/** Orientierungspunkt der Galaxiekarte (ADR 0008, M11.6); von Hand kuratiert; neu holen mit scripts/fetch-landmarks.mjs */
export interface Landmark {
  id: string;
  name: string;
  raDeg: number;
  decDeg: number;
  distancePc: number;
  /** σ_plx/plx > 10 %: Label zeigt „≈“ */
  uncertain: boolean;
  source: string;
}

export const landmarks: readonly Landmark[] = raw;
