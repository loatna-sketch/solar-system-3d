import type { BodyData } from '../data/bodies';
import type { ExoSystem } from '../data/exoplanets';
import { blackbodyHex, equilibriumTempK, planetType, resolvePlanets, type PlanetType } from '../sim/exoplanet';

/** Planetenfarbe als Klasse Typ × T_eq (Tabelle in ADR 0006); Untergrenzen sind inklusive */
export function planetColor(type: PlanetType, teqK: number): string {
  if (type === 'rocky') {
    if (teqK < 175) return '#cfd8e0';
    if (teqK < 320) return '#7c9a8a';
    if (teqK < 1000) return '#b89a78';
    return '#c8502a';
  }
  if (type === 'neptune') return teqK < 400 ? '#8fc8e0' : '#a8b8c8';
  return teqK < 1000 ? '#d2b48c' : '#c8885a';
}

/** Körperliste aus `toBodyData` mit Look ohne Texturen: Sternfarbe aus T_eff (Sonnentextur getönt), Planetenfarbe aus Klasse */
export function styleExoBodies(system: ExoSystem, bodies: BodyData[]): BodyData[] {
  const { teffK, radiusSun } = system.star;
  const planets = new Map(resolvePlanets(system).map((p) => [p.id, p]));
  return bodies.map((b) => {
    if (b.type === 'star') return { ...b, color: blackbodyHex(teffK), tintTexture: true };
    const p = planets.get(b.id);
    if (!p) return b;
    return { ...b, color: planetColor(planetType(p.radiusEarth), equilibriumTempK(teffK, radiusSun, p.aAu)) };
  });
}
