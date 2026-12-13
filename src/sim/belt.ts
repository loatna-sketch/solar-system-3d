import { solveKepler } from './kepler';
import { JD_J2000 } from './time';

/** Asteroidengürtel (ADR 0003): flache Arrays, Winkel in Grad, a in AU, Elemente zur gemeinsamen Epoche `epochJd` (ekliptikal J2000) */
export interface BeltData {
  epochJd: number;
  count: number;
  num: number[];
  /** Leer, wenn der Asteroid keinen Namen trägt */
  name: string[];
  /** Absolute Helligkeit (für M6.5b) */
  H: number[];
  a: number[];
  e: number[];
  I: number[];
  node: number[];
  longPeri: number[];
  L: number[];
  /** Mittlere Bewegung in Grad/Tag */
  n: number[];
}

const DEG = Math.PI / 180;
const TWO_PI = 2 * Math.PI;

/**
 * Zweikörper-Propagation aller Asteroiden nach `jd`; schreibt heliozentrische Positionen (AU, ekliptikal, x y z je Asteroid) in `out` (Länge ≥ 3·count).
 * Gleiche Mathematik wie `heliocentricPosition` (ohne Raten und Libration), aber ohne Allokation pro Asteroid.
 */
export function propagateBelt(belt: BeltData, jd: number, out: Float32Array | Float64Array): void {
  for (let i = 0; i < belt.count; i++) propagateOne(belt, i, jd - belt.epochJd, out, 3 * i);
}

function propagateOne(belt: BeltData, i: number, dt: number, out: Float32Array | Float64Array | number[], k: number): void {
  const a = belt.a[i], e = belt.e[i];
  const longPeri = belt.longPeri[i] * DEG;
  const node = belt.node[i] * DEG;
  const I = belt.I[i] * DEG;
  const argPeri = longPeri - node;
  let M = (belt.L[i] + belt.n[i] * dt) * DEG - longPeri;
  M -= TWO_PI * Math.floor((M + Math.PI) / TWO_PI);
  const E = solveKepler(M, e);
  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cw = Math.cos(argPeri), sw = Math.sin(argPeri);
  const cO = Math.cos(node), sO = Math.sin(node);
  const cI = Math.cos(I), sI = Math.sin(I);
  out[k] = (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp;
  out[k + 1] = (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp;
  out[k + 2] = sw * sI * xp + cw * sI * yp;
}

/** Position des Asteroiden i in double (AU, ekliptikal): für den Fokus im realen Maßstab, wo Float32-Punkte ≈ 27 km danebenliegen */
export function beltPosition(belt: BeltData, i: number, jd: number): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  propagateOne(belt, i, jd - belt.epochJd, out, 0);
  return out;
}

/** ID des Fokusobjekts für Asteroid Nr. `num` (Suche/Auswahl), z. B. `asteroid:4` */
export const ASTEROID_ID_PREFIX = 'asteroid:';
export const asteroidId = (num: number): string => `${ASTEROID_ID_PREFIX}${num}`;
/** Nummer aus einer Asteroiden-ID, sonst `null` */
export function parseAsteroidId(id: string): number | null {
  if (!id.startsWith(ASTEROID_ID_PREFIX)) return null;
  const n = Number(id.slice(ASTEROID_ID_PREFIX.length));
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Datensatz i als `OrbitalElements` (Raten: nur L mit n·36525 pro Jahrhundert), für Vergleich mit `heliocentricPosition` */
export function beltOrbit(belt: BeltData, i: number) {
  return {
    a: [belt.a[i], 0] as [number, number],
    e: [belt.e[i], 0] as [number, number],
    I: [belt.I[i], 0] as [number, number],
    longNode: [belt.node[i], 0] as [number, number],
    longPeri: [belt.longPeri[i], 0] as [number, number],
    L: [belt.L[i] + belt.n[i] * (JD_J2000 - belt.epochJd), belt.n[i] * 36525] as [number, number],
  };
}

/**
 * Radius (km) aus der absoluten Helligkeit H bei angenommener Albedo p: D = 1329 km / √p · 10^(−H/5) (ADR 0003).
 * Vesta (H 3,25) → Durchmesser ≈ 760 km (Radius ≈ 380 km) statt real 525 km Durchmesser (Albedo 0,42 statt 0,15).
 */
export function asteroidRadiusKm(H: number, albedo = 0.15): number {
  return (1329 / Math.sqrt(albedo)) * 10 ** (-H / 5) / 2;
}
