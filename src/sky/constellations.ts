// Sternbilder und Beschriftung im Himmel (ADR 0013, M16.6): rein, ohne Three.js. Richtungen äquatorial J2000.
import type { Vec3 } from '../sim/kepler';
import { declutter, type LabelRect } from '../scene/labelLayout';
import { equatorialDirection } from './stars';

// Stellschrauben (Look-Card M16.6); die Grenze der benannten Sterne steht in scripts/build-sky.mjs
export const LINE_COLOR = '#6f8fc0';
export const LINE_OPACITY = 0.25;

/** `public/data/sky/constellations.json` (scripts/build-sky.mjs) */
export interface ConstellationCatalog {
  /** je Linienzug RA, Dec (Grad), … */
  lines: number[][];
  /** [RA, Dec, deutscher Name]; die Schlange hat zwei Orte */
  labels: [number, number, string][];
}

export async function loadConstellations(): Promise<ConstellationCatalog> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/sky/constellations.json`);
  if (!response.ok) throw new Error(`constellations.json: ${response.status}`);
  return (await response.json()) as ConstellationCatalog;
}

/** Linienzüge → Strecken (je zwei Einheitsvektoren) für `THREE.LineSegments` */
export function lineSegments({ lines }: ConstellationCatalog): Float32Array {
  const position: number[] = [];
  for (const line of lines) {
    for (let i = 0; i + 3 < line.length; i += 2) {
      position.push(...equatorialDirection(line[i], line[i + 1]), ...equatorialDirection(line[i + 2], line[i + 3]));
    }
  }
  return new Float32Array(position);
}

export type SkyLabelKind = 'body' | 'compass' | 'star' | 'constellation';

/** Rang: Körper > Himmelsrichtungen > Sterne (hellere zuerst) > Sternbilder; kleiner = wichtiger */
export function skyLabelPriority(kind: SkyLabelKind, mag = 0): number {
  const rank = { body: 0, compass: 1, star: 2, constellation: 3 }[kind];
  return kind === 'star' ? rank + (mag + 2) / 100 : rank; // Sterne ab −1,44 mag, bleiben unter Rang 3
}

/** `direction` äquatorial, `up` = Zenit-Zeile der Drehmatrix aus `equatorialToHorizon` */
export function aboveHorizon(direction: Vec3, up: Vec3): boolean {
  return up[0] * direction[0] + up[1] * direction[1] + up[2] * direction[2] >= 0;
}

/** Ob es das Label gerade gibt: nie unter dem Horizont, Sternbild-Namen nur mit dem Schalter „Sternbilder“ */
export function skyLabelShown(kind: SkyLabelKind, above: boolean, constellations: boolean): boolean {
  return above && (constellations || kind !== 'constellation');
}

/** Welche Labels stehen bleiben; `blocked` sind Flächen der Bedienelemente, unter denen keines stehen soll */
export function declutterSkyLabels(labels: readonly LabelRect[], blocked: readonly Omit<LabelRect, 'priority' | 'visible'>[]): boolean[] {
  const blockers = blocked.map((b) => ({ ...b, priority: -1, visible: true }));
  // Die Bedienelemente dürfen einander überlappen: `declutter` würde sonst eines davon verwerfen und dessen Fläche freigeben
  const free = labels.map((label) => ({
    ...label,
    visible: label.visible && blockers.every((b) => Math.abs(label.x - b.x) * 2 >= label.w + b.w || Math.abs(label.y - b.y) * 2 >= label.h + b.h),
  }));
  return declutter(free);
}
