import type { OrbitalElements } from '../data/bodies';
import { AU_KM, elementsAt, heliocentricPosition, orbitPoints, type Vec3 } from './kepler';
import { equatorialToEcliptic } from './rotation';
import { sampleTrack, type SpacecraftTrack } from './spacecraft';
import { DAYS_PER_CENTURY, JD_J2000 } from './time';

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

/**
 * GPS und GEO (ADR 0011, M14.6): idealisierte Kreisbahnen ohne Daten aus Horizons, reine Anzeige.
 * Ohne Knotenpräzession; Positionen geozentrisch, ekliptikal J2000, AU.
 */
const GM_EARTH_KM3_S2 = 398_600.4418;
const DEG = Math.PI / 180;

export const GPS = {
  planes: 6,
  perPlane: 4,
  inclinationDeg: 55,
  radiusKm: 26_560,
  /** Versatz je Ebene (Grad) */
  phaseDeg: 15,
  /** Vollausbau 1995-07-17 */
  startJd: 2449915.5,
} as const;

export const GEO = {
  radiusKm: 42_164,
  /** Syncom 3, 1964-08-19 */
  startJd: 2438626.5,
} as const;

export const GPS_PERIOD_DAYS = (2 * Math.PI * Math.sqrt(GPS.radiusKm ** 3 / GM_EARTH_KM3_S2)) / 86_400;

/** Punkt einer Kreisbahn: Radius, Neigung und Knoten zum Erdäquator, Argument der Breite u (Radiant) */
function circularPoint(radiusKm: number, inclination: number, node: number, u: number): Vec3 {
  const a = radiusKm / AU_KM;
  const x = a * Math.cos(u), y = a * Math.sin(u) * Math.cos(inclination), z = a * Math.sin(u) * Math.sin(inclination);
  const c = Math.cos(node), s = Math.sin(node);
  return equatorialToEcliptic([c * x - s * y, s * x + c * y, z]);
}

const gpsNode = (plane: number) => (plane * 2 * Math.PI) / GPS.planes;

/** GPS-Satellit `slot` (0…3) der Ebene `plane` (0…5) zum Zeitpunkt jd */
export function gpsPosition(plane: number, slot: number, jd: number): Vec3 {
  const u0 = ((slot * 360) / GPS.perPlane + plane * GPS.phaseDeg) * DEG;
  const u = u0 + 2 * Math.PI * (((jd - JD_J2000) / GPS_PERIOD_DAYS) % 1);
  return circularPoint(GPS.radiusKm, GPS.inclinationDeg * DEG, gpsNode(plane), u);
}

const circle = (radiusKm: number, inclination: number, node: number) =>
  Array.from({ length: RING_SEGMENTS }, (_, i) => circularPoint(radiusKm, inclination, node, (i / RING_SEGMENTS) * 2 * Math.PI));

/** Stützpunkte des Bahnrings einer GPS-Ebene */
export const gpsOrbit = (plane: number): Vec3[] => circle(GPS.radiusKm, GPS.inclinationDeg * DEG, gpsNode(plane));

/** Stützpunkte des geostationären Kreises (Äquatorebene) */
export const geoOrbit = (): Vec3[] => circle(GEO.radiusKm, 0, 0);
