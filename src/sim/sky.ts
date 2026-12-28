// Himmel von der Erde (ADR 0013, M16.1): ekliptikal J2000 → äquatorial J2000 → Präzession → Sternzeit → Horizont.
// Rein, ohne Three.js. Nutation und ΔT entfallen.
import { AU_KM, type Vec3 } from './kepler';
import { eclipticToEquatorial } from './rotation';
import { centuriesSinceJ2000, JD_J2000 } from './time';

const DEG = Math.PI / 180;
const ARCSEC = DEG / 3600;
/** Erdellipsoid (WGS 84) */
const EARTH_A_KM = 6378.137;
const EARTH_F = 1 / 298.257;

/** Standort auf der Erde in Grad (geodätische Breite; Länge Ost positiv), Höhe 0 m */
export interface Site {
  lat: number;
  lon: number;
}

/** 3×3-Matrix als Zeilen */
export type Mat3 = readonly [Vec3, Vec3, Vec3];

export interface Horizontal {
  /** Nord 0°, Ost 90° */
  azimuthDeg: number;
  /** geometrisch, ohne Refraktion */
  altitudeDeg: number;
  /** topozentrischer Abstand */
  distanceAu: number;
}

const apply = (m: Mat3, [x, y, z]: Vec3): Vec3 => [
  m[0][0] * x + m[0][1] * y + m[0][2] * z,
  m[1][0] * x + m[1][1] * y + m[1][2] * z,
  m[2][0] * x + m[2][1] * y + m[2][2] * z,
];

const multiply = (a: Mat3, b: Mat3): Mat3 =>
  a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]) as Vec3) as unknown as Mat3;

/** Präzession IAU 1976: mittlerer Äquator J2000 → mittlerer Äquator des Datums */
function precession(jd: number): Mat3 {
  const t = centuriesSinceJ2000(jd);
  const zeta = (2306.2181 * t + 0.30188 * t * t) * ARCSEC;
  const z = (2306.2181 * t + 1.09468 * t * t) * ARCSEC;
  const theta = (2004.3109 * t - 0.42665 * t * t) * ARCSEC;
  const [cZeta, sZeta] = [Math.cos(zeta), Math.sin(zeta)];
  const [cZ, sZ] = [Math.cos(z), Math.sin(z)];
  const [cTheta, sTheta] = [Math.cos(theta), Math.sin(theta)];
  return [
    [cZ * cTheta * cZeta - sZ * sZeta, -cZ * cTheta * sZeta - sZ * cZeta, -cZ * sTheta],
    [sZ * cTheta * cZeta + cZ * sZeta, -sZ * cTheta * sZeta + cZ * cZeta, -sZ * sTheta],
    [sTheta * cZeta, -sTheta * sZeta, cTheta],
  ];
}

/** Mittlere Ortssternzeit in Radiant */
function siderealAngle(jd: number, lonDeg: number): number {
  const t = centuriesSinceJ2000(jd);
  return ((280.46061837 + 360.98564736629 * (jd - JD_J2000) + 0.000387933 * t * t + lonDeg) % 360) * DEG;
}

/** Äquatorial des Datums → (Ost, Zenit, Süd) */
function localFrame(lst: number, latDeg: number): Mat3 {
  const [c, s] = [Math.cos(lst), Math.sin(lst)];
  const [cLat, sLat] = [Math.cos(latDeg * DEG), Math.sin(latDeg * DEG)];
  return [
    [-s, c, 0],
    [cLat * c, cLat * s, sLat],
    [sLat * c, sLat * s, -cLat],
  ];
}

/** Drehmatrix äquatorial J2000 → Horizontsystem (Ost, Zenit, Süd) */
export function equatorialToHorizon(jd: number, site: Site): Mat3 {
  return multiply(localFrame(siderealAngle(jd, site.lon), site.lat), precession(jd));
}

/** Beobachterort relativ zum Erdmittelpunkt, äquatorial des Datums, AU */
function observer(lst: number, latDeg: number): Vec3 {
  const e2 = EARTH_F * (2 - EARTH_F);
  const sLat = Math.sin(latDeg * DEG);
  const n = EARTH_A_KM / Math.sqrt(1 - e2 * sLat * sLat) / AU_KM;
  const r = n * Math.cos(latDeg * DEG);
  return [r * Math.cos(lst), r * Math.sin(lst), n * (1 - e2) * sLat];
}

/** Topozentrische Horizontkoordinaten zu einem geozentrischen Vektor (ekliptikal J2000, AU) */
export function horizontalOf(geocentricEcliptic: Vec3, jd: number, site: Site): Horizontal {
  const lst = siderealAngle(jd, site.lon);
  const frame = localFrame(lst, site.lat);
  const geocentric = apply(precession(jd), eclipticToEquatorial(geocentricEcliptic));
  const o = observer(lst, site.lat);
  const [east, up, south] = apply(frame, [geocentric[0] - o[0], geocentric[1] - o[1], geocentric[2] - o[2]]);
  const distanceAu = Math.hypot(east, up, south);
  const azimuthDeg = (Math.atan2(east, -south) / DEG + 360) % 360;
  return { azimuthDeg, altitudeDeg: Math.asin(up / distanceAu) / DEG, distanceAu };
}

/** Atmosphärische Refraktion in Grad nach Sæmundsson, zur geometrischen Höhe zu addieren (h auf ≥ −1° begrenzt) */
export function refractionDeg(altitudeDeg: number): number {
  const h = Math.max(-1, altitudeDeg);
  return 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * DEG) / 60;
}

/** Scheinbarer Durchmesser einer Kugel in Grad */
export function angularDiameterDeg(radiusKm: number, distanceAu: number): number {
  return (2 * Math.asin(radiusKm / (distanceAu * AU_KM))) / DEG;
}
