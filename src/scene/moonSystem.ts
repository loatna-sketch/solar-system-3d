import type { OrbitalElements } from '../data/bodies';
import { AU_KM, sceneMoonDistance, sceneRadius, type ScaleConfig } from '../scale';
import { DAYS_PER_CENTURY } from '../sim/time';

/** Segmentgrenzen der Mondbahnlinien (ADR 0003) */
export const MOON_SEGMENTS_MIN = 256;
export const MOON_SEGMENTS_MAX = 4096;
/** Höchstalter einer Mondbahnlinie in Tagen */
export const MOON_REBUILD_MAX_DAYS = 30;

/**
 * Segmente einer Mondbahnlinie: kleinste Zweierpotenz N mit realer Sagitta a(1+e)(π/N)²/2 < 0,1 r_Mond,
 * begrenzt auf 256…4096 (Erdmond 256, Phoebe/Himalia 4096).
 */
export function moonOrbitSegments(orbit: OrbitalElements, moonRadiusKm: number): number {
  const apoapsisKm = orbit.a[0] * (1 + orbit.e[0]) * AU_KM;
  let n = MOON_SEGMENTS_MIN;
  while (n < MOON_SEGMENTS_MAX && (apoapsisKm * (Math.PI / n) ** 2) / 2 >= 0.1 * moonRadiusKm) n *= 2;
  return n;
}

/**
 * Tage, nach denen eine sichtbare Mondbahnlinie neu gebaut wird: min(30 d, 1° / schnellste |Ω̇|, |ϖ̇|).
 * Die Ebene und die Apsidenlinie drehen sich; 1° Drift ist bei kleinen Monden schon mehrere Radien.
 */
export function moonRebuildDays(orbit: OrbitalElements): number {
  const fastestDegPerDay = Math.max(Math.abs(orbit.longNode[1]), Math.abs(orbit.longPeri[1])) / DAYS_PER_CENTURY;
  return Math.min(MOON_REBUILD_MAX_DAYS, fastestDegPerDay > 0 ? 1 / fastestDegPerDay : Infinity);
}

/** Muss die Linie neu gebaut werden (Epoche zu alt, Maßstab oder Datum geändert)? */
export function moonLineStale(jd: number, lineEpochJd: number, rebuildDays: number): boolean {
  return Math.abs(jd - lineEpochJd) > rebuildDays;
}

/**
 * Detailstufe: Label und Bahnlinie eines Mondes sind sichtbar, solange sein System fokussiert ist und die Kamera
 * näher als max(3 · d_Mond,Szene, 10 · R_p,Szene) am Elternkörper ist (d_Mond = große Halbachse).
 * Die Kugel wird immer gerendert.
 */
export function moonDetailRadius(orbit: OrbitalElements, parentRadiusKm: number, cfg: ScaleConfig): number {
  return Math.max(3 * sceneMoonDistance(orbit.a[0], parentRadiusKm, cfg), 10 * sceneRadius(parentRadiusKm, cfg));
}

export function isMoonDetailVisible(cameraToParent: number, detailRadius: number, systemFocused: boolean): boolean {
  return systemFocused && cameraToParent < detailRadius;
}

/**
 * System des Fokus: der fokussierte Körper selbst, bei einem Mond sein Elternkörper; `null` in der Übersicht.
 * Nur dessen Monde zeigen Label und Bahnlinie, sonst ragen große, exzentrische Systeme (Nereid, Uranus-Monde)
 * im komprimierten Maßstab in die Nachbarsysteme.
 */
export function focusedSystemId(focus: { id: string; parent?: string } | undefined): string | null {
  return focus ? (focus.parent ?? focus.id) : null;
}
