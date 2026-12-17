import type { BodyData } from '../data/bodies';
import type { ExoPlanet, ExoSystem } from '../data/exoplanets';

const DEG = Math.PI / 180;
const J2000 = 2451545.0;
const SUN_RADIUS_KM = 695_700;
const EARTH_RADIUS_KM = 6371;

/** Pol = Ekliptik-Nordpol (RA/Dec, ICRF): die Achse steht senkrecht auf der Bezugsebene, rotation.ts bleibt unverändert (ADR 0006) */
const ECLIPTIC_POLE = { ra: 270, dec: 66.5607 };

/** Ein Planet mit allen Defaults aufgelöst; `estimated` nennt die Felder, die Defaults sind (ADR 0006) */
export interface ResolvedPlanet {
  id: string;
  name: string;
  periodDays: number;
  aAu: number;
  e: number;
  omegaDeg: number;
  /** Inklination zur Himmelsebene (Grad) */
  inclinationDeg: number;
  /** Transit-/Konjunktionsmitte (JD) oder `null`, wenn unbekannt */
  t0Bjd: number | null;
  tPeriBjd: number | null;
  radiusEarth: number;
  massEarth: number | null;
  /** Felder mit Default: 'e' | 'omegaDeg' | 'inclinationDeg' | 'radiusEarth' */
  estimated: string[];
  /** Weder t0Bjd noch tPeriBjd bekannt: die Bahnphase ist erfunden („Bahnposition geschätzt“) */
  positionEstimated: boolean;
}

/** Masse-Radius-Beziehung nach Chen & Kipping 2017 (M⊕ → R⊕); stetig bei 2,04 M⊕, Deckel 1 R_J = 11,2 R⊕ */
export function radiusFromMass(massEarth: number): number {
  if (massEarth <= 2.04) return massEarth ** 0.279;
  return Math.min(1.22 * (massEarth / 2.04) ** 0.589, 11.2);
}

/** Kepler III: a in AU aus P (Tage) und Sternmasse (M☉) */
export function keplerSemiMajorAxisAu(periodDays: number, starMassSun: number): number {
  return (starMassSun * (periodDays / 365.25) ** 2) ** (1 / 3);
}

/** Systeminklination i_sys = Median der bekannten i (keins bekannt: 90°) */
export function systemInclinationDeg(planets: readonly ExoPlanet[]): number {
  const known = planets.map((p) => p.inclinationDeg).filter((i): i is number => typeof i === 'number').sort((a, b) => a - b);
  if (known.length === 0) return 90;
  const mid = known.length >> 1;
  return known.length % 2 ? known[mid] : (known[mid - 1] + known[mid]) / 2;
}

export function resolvePlanet(system: ExoSystem, p: ExoPlanet): ResolvedPlanet {
  if (p.radiusEarth == null && p.massEarth == null) throw new Error(`${p.id}: radiusEarth oder massEarth fehlt`);
  const estimated: string[] = [];
  const e = p.e ?? (estimated.push('e'), 0);
  const omegaDeg = p.omegaDeg ?? (estimated.push('omegaDeg'), 90);
  const inclinationDeg = p.inclinationDeg ?? (estimated.push('inclinationDeg'), systemInclinationDeg(system.planets));
  const radiusEarth = p.radiusEarth ?? (estimated.push('radiusEarth'), radiusFromMass(p.massEarth!));
  const t0Bjd = p.t0Bjd ?? null;
  const tPeriBjd = p.tPeriBjd ?? null;
  return {
    id: p.id,
    name: p.name,
    periodDays: p.periodDays,
    aAu: p.aAu ?? keplerSemiMajorAxisAu(p.periodDays, system.star.massSun),
    e,
    omegaDeg,
    inclinationDeg,
    t0Bjd,
    tPeriBjd,
    radiusEarth,
    massEarth: p.massEarth ?? null,
    estimated,
    positionEstimated: t0Bjd === null && tPeriBjd === null,
  };
}

/** Aufgelöste Planeten, nach Umlaufzeit sortiert */
export function resolvePlanets(system: ExoSystem): ResolvedPlanet[] {
  return system.planets.map((p) => resolvePlanet(system, p)).sort((a, b) => a.periodDays - b.periodDays);
}

/** Kürzeste Umlaufzeit des Systems (Tage) */
export function innerPeriodDays(system: ExoSystem): number {
  return Math.min(...system.planets.map((p) => p.periodDays));
}

/**
 * Elemente im Systemrahmen (ADR 0006): Bezugsebene = mittlere Bahnebene, die Erde liegt in Richtung d = (0, sin i_sys, cos i_sys).
 * Ω = 0° (i ≥ i_sys) bzw. 180°, I = |i − i_sys|, ϖ = ω. Transit/Konjunktion bei u = ω + f = 90° (Ω = 0°) bzw. 270° (Ω = 180°):
 * Mit Ω = 180° kippt die Ebene zur anderen Seite, deshalb liegt der erdnächste Punkt bei u = Ω + 90°; ϖ = ω hält die Rechnung für beide gleich.
 */
function orbitOf(p: ResolvedPlanet, iSysDeg: number): BodyData['orbit'] {
  const node = p.inclinationDeg >= iSysDeg ? 0 : 180;
  const inc = Math.abs(p.inclinationDeg - iSysDeg);
  const n = 360 / p.periodDays; // °/d
  const fTr = (90 - p.omegaDeg) * DEG;
  const eTr = 2 * Math.atan(Math.sqrt((1 - p.e) / (1 + p.e)) * Math.tan(fTr / 2));
  const mTr = (eTr - p.e * Math.sin(eTr)) / DEG;
  let l0: number;
  if (p.t0Bjd !== null) l0 = p.omegaDeg + mTr - n * (p.t0Bjd - J2000);
  else if (p.tPeriBjd !== null) l0 = p.omegaDeg - n * (p.tPeriBjd - J2000); // M = 0 bei T_peri
  else l0 = p.omegaDeg + mTr; // Konjunktion bei J2000
  l0 = ((l0 % 360) + 360) % 360; // exakt (fmod): hält den Betrag klein
  return {
    a: [p.aAu, 0],
    e: [p.e, 0],
    I: [inc, 0],
    L: [l0, n * 36525],
    longPeri: [p.omegaDeg, 0],
    longNode: [node, 0],
  };
}

/** Richtung zur Erde im Systemrahmen (ekliptikale Achsen, Einheitsvektor) */
export function earthDirection(system: ExoSystem): [number, number, number] {
  const i = systemInclinationDeg(system.planets) * DEG;
  return [0, Math.sin(i), Math.cos(i)];
}

/** Stern und Planeten (nach P sortiert) als `BodyData`; ab hier ist alles wie im Sonnensystem (ADR 0006) */
export function toBodyData(system: ExoSystem): BodyData[] {
  const iSys = systemInclinationDeg(system.planets);
  const star: BodyData = {
    id: system.id,
    name: system.name,
    type: 'star',
    radiusKm: system.star.radiusSun * SUN_RADIUS_KM,
    color: '#ffa24c',
    texture: '2k_sun.jpg',
    pole: ECLIPTIC_POLE,
    rotation: { w0: 0, rate: 0 },
  };
  const planets = resolvePlanets(system).map(
    (p): BodyData => ({
      id: p.id,
      name: p.name,
      type: 'planet',
      radiusKm: p.radiusEarth * EARTH_RADIUS_KM,
      color: '#9c9690',
      pole: ECLIPTIC_POLE,
      rotation: { w0: 0, rate: 360 / p.periodDays },
      synchronous: true,
      orbit: orbitOf(p, iSys),
    }),
  );
  return [star, ...planets];
}
