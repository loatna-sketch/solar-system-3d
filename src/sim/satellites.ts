import type { OrbitalElements } from '../data/bodies';
import { elementsAt, heliocentricPosition, orbitPoints, type Vec3 } from './kepler';
import { equatorialToEcliptic } from './rotation';
import { sampleTrack, type SpacecraftTrack } from './spacecraft';
import { DAYS_PER_CENTURY } from './time';

/**
 * Erdsatelliten und Weltraumteleskope (ADR 0011, M14.1, M14.4). Positionen geozentrisch, ekliptikal J2000, AU; Zeit als JD (TDB).
 * Daten aus JPL Horizons (scripts/fetch-satellites.mjs): public/data/satellites/index.json + <id>.json (nur Spuren).
 */
interface SatelliteBase {
  id: string;
  name: string;
  kind: 'telescope' | 'station';
  horizons: string;
  startJd: number;
  endJd: number;
}

/** Erdorbiter: mittlere Kepler-Elemente, **geozentrisch-äquatorial** (der Knoten dreht um den Erdpol) */
export type ElementSatellite = SatelliteBase & { source: 'elements'; elements: OrbitalElements };
/** L2-Teleskop: Bahnspur (ein Abschnitt, `frame: 'earth'`) */
export type TrackSatellite = SatelliteBase & { source: 'track'; track: SpacecraftTrack };
export type Satellite = ElementSatellite | TrackSatellite;
/** Zeile in index.json: die Spur liegt in einer eigenen Datei */
export type SatelliteEntry = ElementSatellite | (SatelliteBase & { source: 'track' });

/** Geozentrische Position (AU) bei jd oder `null` außerhalb der Abdeckung */
export function satellitePosition(sat: Satellite, jd: number): Vec3 | null {
  if (sat.source === 'track') return sampleTrack(sat.track, jd)?.r ?? null;
  if (jd < sat.startJd || jd > sat.endJd) return null;
  return equatorialToEcliptic(heliocentricPosition(sat.elements, jd));
}

/** Stützpunkte je Bahnring */
export const RING_SEGMENTS = 256;

/** Stützpunkte des Bahnrings zum Zeitpunkt jd (geozentrisch, ekliptikal J2000, AU) */
export function satelliteOrbit(sat: ElementSatellite, jd: number): Vec3[] {
  return orbitPoints(sat.elements, jd, RING_SEGMENTS).map(equatorialToEcliptic);
}

/** Einheitsvektor senkrecht zur Bahnebene (Drehsinn), ekliptikal J2000 */
export function orbitNormal(sat: ElementSatellite, jd: number): Vec3 {
  const { I, longNode } = elementsAt(sat.elements, jd);
  return equatorialToEcliptic([Math.sin(I) * Math.sin(longNode), -Math.sin(I) * Math.cos(longNode), Math.cos(I)]);
}

/** Umlaufzeit (Tage) aus der Rate der mittleren Länge */
export function orbitPeriodDays(sat: ElementSatellite): number {
  return (360 * DAYS_PER_CENTURY) / sat.elements.L[1];
}

/** Umläufe je Sekunde Echtzeit; `simDaysPerSecond` ist bei Pause 0 */
export function turnsPerSecond(periodDays: number, simDaysPerSecond: number): number {
  return Math.abs(simDaysPerSecond) / periodDays;
}
