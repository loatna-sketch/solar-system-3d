import type { ExoSystem } from '../data/exoplanets';
import type { Landmark } from '../data/landmarks';
import { equatorialToGalactic, galacticCartesian } from '../sim/galactic';
import { parsecToLightYears } from '../sim/exoplanet';
import { formatLightYears } from '../ui/format';
import { systemPageHref } from './galaxyUrl';

/** Sonnenumgebung (ADR 0008, M11.4): Richtung echt, Abstand logarithmisch komprimiert; rein, ohne Three.js */
export type Vec3 = [number, number, number];

/** log-Maßstab: r = 10 · log10(1 + d / 1 Lj), d in Lichtjahren (Proxima 7,19; 1000 Lj 30,0) */
export function nearRadius(dLy: number): number {
  return 10 * Math.log10(1 + dLy);
}

/** linearer Maßstab: r = d · k, k so, dass FIT_LY in beiden Maßstäben gleich weit liegt (ADR 0008) */
export const NEAR_FIT_LY = 3000;
export const NEAR_LINEAR_K = nearRadius(NEAR_FIT_LY) / NEAR_FIT_LY;

export function nearRadiusLinear(dLy: number): number {
  return dLy * NEAR_LINEAR_K;
}

/** Überblendung r(t) = (1 − t) · r_log + t · r_lin, t ∈ [0, 1] (t exakt 0/1 → exakt log/linear) */
export function nearRadiusAt(dLy: number, t: number): number {
  if (t <= 0) return nearRadius(dLy);
  if (t >= 1) return nearRadiusLinear(dLy);
  return (1 - t) * nearRadius(dLy) + t * nearRadiusLinear(dLy);
}

/** Einheitsrichtung in der Szene für (l, b): (x, z, −y) */
export function nearDirection(lDeg: number, bDeg: number): Vec3 {
  const [x, y, z] = galacticCartesian(lDeg, bDeg, 1);
  return [x, z, -y];
}

/** Szeneposition (x, y, z) = (galaktisch x, z, −y) für Richtung (l, b) und Abstand d [Lj] im log-Maßstab; Sonne = Ursprung */
export function nearPosition(lDeg: number, bDeg: number, dLy: number): Vec3 {
  const [x, y, z] = galacticCartesian(lDeg, bDeg, 1);
  const r = nearRadius(dLy);
  return [x * r, z * r, -y * r];
}

export interface NearMarker {
  id: string;
  name: string;
  /** „TRAPPIST-1 · 40,7 Lj“ */
  label: string;
  position: Vec3;
  /** Einheitsrichtung (Szene) und Abstand [Lj] für den Maßstabswechsel */
  direction: Vec3;
  distanceLy: number;
  /** `index.html?system=<id>` (nur `quality` übernommen) */
  href: string;
}

/** Ein Marker je System mit RA/Dec und Entfernung; Systeme ohne Position erscheinen nicht (ADR 0008) */
export function nearMarkers(systems: readonly ExoSystem[], search: string): NearMarker[] {
  const out: NearMarker[] = [];
  for (const s of systems) {
    if (s.raDeg == null || s.decDeg == null || s.distancePc == null) continue;
    const { lDeg, bDeg } = equatorialToGalactic(s.raDeg, s.decDeg);
    const dLy = parsecToLightYears(s.distancePc);
    out.push({
      id: s.id,
      name: s.name,
      label: `${s.name} · ${formatLightYears(s.distancePc)}`,
      position: nearPosition(lDeg, bDeg, dLy),
      direction: nearDirection(lDeg, bDeg),
      distanceLy: dLy,
      href: systemPageHref(search, s.id),
    });
  }
  return out;
}

export interface NearLandmark {
  id: string;
  /** „Sirius · 8,6 Lj“, bei unsicherer Parallaxe „Deneb · ≈ 1400 Lj“ */
  label: string;
  direction: Vec3;
  distanceLy: number;
}

/** Orientierungspunkte (M11.6): nicht wählbar, Richtung echt, Abstand wie die Systeme */
export function nearLandmarks(list: readonly Landmark[]): NearLandmark[] {
  return list.map((m) => {
    const { lDeg, bDeg } = equatorialToGalactic(m.raDeg, m.decDeg);
    return {
      id: m.id,
      label: `${m.name} · ${m.uncertain ? '≈ ' : ''}${formatLightYears(m.distancePc)}`,
      direction: nearDirection(lDeg, bDeg),
      distanceLy: parsecToLightYears(m.distancePc),
    };
  });
}

/** Ringe in der galaktischen Ebene (Lj) mit Beschriftung */
export const NEAR_RINGS_LY = [10, 100, 1000] as const;
