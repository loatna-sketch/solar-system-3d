import type { Vec3 } from '../sim/kepler';

/** Segmente pro Bahnlinie: Sagitta < 0,1 R für alle Planeten im realen Maßstab (ADR 0002) */
export const ORBIT_SEGMENTS = 4096;

/**
 * Bahnlinien-Vertices relativ zu einem Anker (Szenen-Einheiten), als float32 für die GPU.
 * Die Subtraktion läuft in double; float32 trägt nur noch kleine Werte nahe beim Anker
 * (Fehler ≈ 6e-8 × Abstand zum Anker statt × Abstand zur Sonne). `line.position = anker` gibt den Versatz zurück.
 * `out` (gleiche Länge) wird wiederverwendet, sonst neu angelegt.
 */
export function anchorPoints(points64: readonly Vec3[], anchor: Vec3, out?: Float32Array): Float32Array {
  const result = out?.length === points64.length * 3 ? out : new Float32Array(points64.length * 3);
  points64.forEach(([x, y, z], i) => {
    result[3 * i] = x - anchor[0];
    result[3 * i + 1] = y - anchor[1];
    result[3 * i + 2] = z - anchor[2];
  });
  return result;
}

/** Abstand, ab dem der Anker neu gesetzt wird: `factor` Radien des Fokus (Fehler dann ≤ 6e-8 × factor R) */
export const REANCHOR_RADII = 1000;

/** Hat sich das Ziel so weit vom Anker entfernt, dass die Bahnlinien neu relativ zu ihm aufgebaut werden müssen? */
export function needsReanchor(anchor: Vec3, target: Vec3, referenceRadius: number, radii = REANCHOR_RADII): boolean {
  return Math.hypot(target[0] - anchor[0], target[1] - anchor[1], target[2] - anchor[2]) > radii * referenceRadius;
}
