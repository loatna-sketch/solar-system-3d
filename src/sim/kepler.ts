import type { OrbitalElements } from '../data/bodies';
import { centuriesSinceJ2000 } from './time';

/** Heliozentrische Position, ekliptikal J2000, in AU (z = ekliptisch Nord) */
export type Vec3 = [number, number, number];

export interface ElementsAtEpoch {
  a: number;
  e: number;
  /** Alle Winkel in Radiant */
  I: number;
  /** Argument des Perihels ω = ϖ − Ω */
  argPeri: number;
  longNode: number;
  /** Mittlere Anomalie, normiert auf [−π, π) */
  M: number;
}

/** Astronomische Einheit in km (IAU 2012) */
export const AU_KM = 149_597_870.7;
/** Mittlerer Erdradius (km), gleich `radiusKm` der Erde in bodies.json */
export const EARTH_RADIUS_KM = 6371;

const DEG = Math.PI / 180;

function normalizeAngle(rad: number): number {
  const twoPi = 2 * Math.PI;
  return rad - twoPi * Math.floor((rad + Math.PI) / twoPi);
}

/** Resonanz-Term in L (Radiant), 0 ohne `libration` */
function libration(orbit: OrbitalElements, T: number): number {
  const l = orbit.libration;
  return l ? l.amp * DEG * Math.sin(((2 * Math.PI * T * 100) / l.periodYears) + l.phase * DEG) : 0;
}

export function elementsAt(orbit: OrbitalElements, jd: number): ElementsAtEpoch {
  const T = centuriesSinceJ2000(jd);
  const at = ([v, rate]: [number, number]) => v + rate * T;
  const longPeri = at(orbit.longPeri) * DEG;
  const longNode = at(orbit.longNode) * DEG;
  return {
    a: at(orbit.a),
    e: at(orbit.e),
    I: at(orbit.I) * DEG,
    argPeri: longPeri - longNode,
    longNode,
    M: normalizeAngle(at(orbit.L) * DEG + libration(orbit, T) - longPeri),
  };
}

/** Löst die Kepler-Gleichung E − e·sin E = M per Newton-Verfahren (M, E in Radiant, 0 ≤ e < 1). */
export function solveKepler(M: number, e: number, tolerance = 1e-6 * DEG): number {
  let E = e < 0.8 ? M : Math.PI * Math.sign(M || 1);
  for (let i = 0; i < 50; i++) {
    const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < tolerance) break;
  }
  return E;
}

/** Dreht einen Vektor aus der Bahnebene (x' zum Perihel) in die Ekliptik */
function rotateToEcliptic(el: ElementsAtEpoch, xp: number, yp: number): Vec3 {
  const cw = Math.cos(el.argPeri), sw = Math.sin(el.argPeri);
  const cO = Math.cos(el.longNode), sO = Math.sin(el.longNode);
  const cI = Math.cos(el.I), sI = Math.sin(el.I);

  return [
    (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
    (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp,
    sw * sI * xp + cw * sI * yp,
  ];
}

/** Position aus Elementen bei gegebener exzentrischer Anomalie E */
function positionFromE(el: ElementsAtEpoch, E: number): Vec3 {
  return rotateToEcliptic(el, el.a * (Math.cos(E) - el.e), el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E));
}

export function heliocentricPosition(orbit: OrbitalElements, jd: number): Vec3 {
  const el = elementsAt(orbit, jd);
  return positionFromE(el, solveKepler(el.M, el.e));
}

/** Stützpunkte der vollständigen Bahnellipse zum Zeitpunkt jd (gleichmäßig in E verteilt) */
export function orbitPoints(orbit: OrbitalElements, jd: number, segments = 256): Vec3[] {
  const el = elementsAt(orbit, jd);
  return Array.from({ length: segments }, (_, i) => positionFromE(el, (i / segments) * 2 * Math.PI));
}

/**
 * Heliozentrischer Zustand (Position AU, Geschwindigkeit AU/d) aus den Elementen: v = dr/dE · n/(1 − e cos E) mit n = √(μ/a³).
 * `mu` = GM in AU³/d² (Sonne + Körper); ADR 0005.
 */
export function heliocentricState(orbit: OrbitalElements, jd: number, mu: number): { r: Vec3; v: Vec3 } {
  const el = elementsAt(orbit, jd);
  const E = solveKepler(el.M, el.e);
  const cE = Math.cos(E), sE = Math.sin(E);
  const b = el.a * Math.sqrt(1 - el.e * el.e);
  const dEdt = Math.sqrt(mu / (el.a * el.a * el.a)) / (1 - el.e * cE);
  return {
    r: rotateToEcliptic(el, el.a * (cE - el.e), b * sE),
    v: rotateToEcliptic(el, -el.a * sE * dEdt, b * cE * dEdt),
  };
}
