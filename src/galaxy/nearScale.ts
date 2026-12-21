import type { ExoSystem } from '../data/exoplanets';
import { equatorialToGalactic, galacticCartesian } from '../sim/galactic';
import { parsecToLightYears } from '../sim/exoplanet';
import { formatLightYears } from '../ui/infoPanel';
import { systemPageHref } from './galaxyUrl';

/** Sonnenumgebung (ADR 0008, M11.4): Richtung echt, Abstand logarithmisch komprimiert; rein, ohne Three.js */
export type Vec3 = [number, number, number];

/** log-Maßstab: r = 10 · log10(1 + d / 1 Lj), d in Lichtjahren (Proxima 7,19; 1000 Lj 30,0) */
export function nearRadius(dLy: number): number {
  return 10 * Math.log10(1 + dLy);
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
  /** `index.html?system=<id>` (nur `quality` übernommen) */
  href: string;
}

/** Ein Marker je System mit RA/Dec und Entfernung; Systeme ohne Position erscheinen nicht (ADR 0008) */
export function nearMarkers(systems: readonly ExoSystem[], search: string): NearMarker[] {
  const out: NearMarker[] = [];
  for (const s of systems) {
    if (s.raDeg == null || s.decDeg == null || s.distancePc == null) continue;
    const { lDeg, bDeg } = equatorialToGalactic(s.raDeg, s.decDeg);
    out.push({
      id: s.id,
      name: s.name,
      label: `${s.name} · ${formatLightYears(s.distancePc)}`,
      position: nearPosition(lDeg, bDeg, parsecToLightYears(s.distancePc)),
      href: systemPageHref(search, s.id),
    });
  }
  return out;
}

/** Ringe in der galaktischen Ebene (Lj) mit Beschriftung */
export const NEAR_RINGS_LY = [10, 100, 1000] as const;
