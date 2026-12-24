import type { Vec3 } from './kepler';
import { sampleTrack, type SpacecraftTrack } from './spacecraft';

/**
 * Erdsatelliten und Weltraumteleskope (ADR 0011, M14.1). Positionen geozentrisch, ekliptikal J2000, AU; Zeit als JD (TDB).
 * Daten aus JPL Horizons (scripts/fetch-satellites.mjs): public/data/satellites/index.json + <id>.json.
 */
export interface SatelliteEntry {
  id: string;
  name: string;
  kind: 'telescope' | 'station';
  source: 'track';
  horizons: string;
  startJd: number;
  endJd: number;
}

/** Eintrag samt geladener Bahnspur (ein Abschnitt, `frame: 'earth'`) */
export interface Satellite extends SatelliteEntry {
  track: SpacecraftTrack;
}

/** Geozentrische Position (AU) bei jd oder `null` außerhalb der Abdeckung */
export function satellitePosition(sat: Satellite, jd: number): Vec3 | null {
  return sampleTrack(sat.track, jd)?.r ?? null;
}
