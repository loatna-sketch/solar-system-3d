import * as THREE from 'three';
import { toScene, type ScaleConfig } from '../scale';
import type { Vec3 } from '../sim/kepler';

/**
 * Spuren der Sandbox (ADR 0005, M8.6): Ringpuffer je Körper, heliozentrisch zur Sandbox-Sonne in AU.
 * Ein neuer Punkt kommt hinzu, wenn seit dem letzten ≥ P/256 vergangen ist.
 */
export const TRAIL_CAPACITY = 1024;
export const TRAIL_OPACITY = 0.6;
/** Abstand in Tagen für Körper ohne Kepler-Umlaufzeit (Sonne, Besucherstern) */
export const TRAIL_DEFAULT_SPACING_DAYS = 30;

/** Kepler-Umlaufzeit in Tagen aus der großen Halbachse in AU (Sonnenmasse; 3. Keplersches Gesetz in Jahren) */
export const keplerPeriodDays = (aAu: number): number => 365.25 * aAu ** 1.5;

/** Abstand zwischen zwei Spurpunkten in Tagen: P/256, ohne Umlaufzeit 30 d */
export const trailSpacingDays = (periodDays?: number): number => (periodDays && periodDays > 0 ? periodDays / 256 : TRAIL_DEFAULT_SPACING_DAYS);

/** Ringpuffer fester Größe für 3D-Punkte; der älteste Punkt fällt bei Überlauf weg. */
export class TrailBuffer {
  private readonly data: Float64Array;
  private head = 0; // nächster Schreibindex
  private n = 0;
  /** Zeit (JD) des zuletzt hinzugefügten Punkts; null = leer */
  lastJd: number | null = null;

  constructor(readonly capacity = TRAIL_CAPACITY) {
    this.data = new Float64Array(3 * capacity);
  }

  get count(): number {
    return this.n;
  }

  push(x: number, y: number, z: number): void {
    const i = 3 * this.head;
    this.data[i] = x;
    this.data[i + 1] = y;
    this.data[i + 2] = z;
    this.head = (this.head + 1) % this.capacity;
    this.n = Math.min(this.n + 1, this.capacity);
  }

  /** Punkt hinzufügen, wenn seit dem letzten ≥ `spacingDays` vergangen sind (in beiden Zeitrichtungen); Rückgabe: hinzugefügt? */
  offer(jd: number, p: Vec3, spacingDays: number): boolean {
    if (this.lastJd !== null && Math.abs(jd - this.lastJd) < spacingDays) return false;
    this.push(p[0], p[1], p[2]);
    this.lastJd = jd;
    return true;
  }

  /** i-ter Punkt, 0 = ältester */
  get(i: number, out: Vec3 = [0, 0, 0]): Vec3 {
    const k = 3 * ((this.head - this.n + i + 2 * this.capacity) % this.capacity);
    out[0] = this.data[k];
    out[1] = this.data[k + 1];
    out[2] = this.data[k + 2];
    return out;
  }

  clear(): void {
    this.head = 0;
    this.n = 0;
    this.lastJd = null;
  }
}

export interface TrailSpec {
  id: string;
  color: string;
  periodDays?: number;
}

interface Trail {
  spec: TrailSpec;
  spacing: number;
  buffer: TrailBuffer;
  line: THREE.Line;
  /** Vertices neu schreiben (neuer Punkt, Maßstab oder Anker geändert) */
  dirty: boolean;
}

export interface TrailSet {
  group: THREE.Group;
  /** Punkte nachführen und die Linien aktualisieren; `positions` = heliozentrisch zur Sandbox-Sonne (AU) */
  update(jd: number, positions: ReadonlyMap<string, Vec3>, cfg: ScaleConfig, scaleStamp: number, anchor: Vec3): void;
  /** Alle Spuren leeren (Neustart), mit `id` nur die eine (Besucherstern ersetzt) */
  clear(id?: string): void;
  /** Sichtbarkeit der Linien */
  setVisible(visible: boolean): void;
}

export function createTrails(specs: TrailSpec[]): TrailSet {
  const group = new THREE.Group();
  group.visible = false;
  const trails: Trail[] = specs.map((spec) => {
    const geometry = new THREE.BufferGeometry();
    // +1 Vertex: die aktuelle Körperposition, damit die Spur am Körper endet
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * (TRAIL_CAPACITY + 1)), 3));
    geometry.setDrawRange(0, 0);
    const material = new THREE.LineBasicMaterial({ color: spec.color, transparent: true, opacity: TRAIL_OPACITY, depthWrite: false });
    const line = new THREE.Line(geometry, material);
    line.frustumCulled = false; // Begrenzungskugel wird nicht nachgeführt
    group.add(line);
    return { spec, spacing: trailSpacingDays(spec.periodDays), buffer: new TrailBuffer(), line, dirty: true };
  });

  let stamp = -1;
  let anchorX = NaN, anchorY = NaN, anchorZ = NaN;
  const tmp: Vec3 = [0, 0, 0];

  return {
    group,
    update(jd, positions, cfg, scaleStamp, anchor) {
      const moved = scaleStamp !== stamp || anchor[0] !== anchorX || anchor[1] !== anchorY || anchor[2] !== anchorZ;
      stamp = scaleStamp;
      [anchorX, anchorY, anchorZ] = anchor;
      for (const t of trails) {
        const p = positions.get(t.spec.id);
        if (!p) continue;
        if (t.buffer.offer(jd, p, t.spacing)) t.dirty = true;
        const attr = t.line.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const n = t.buffer.count;
        if (t.dirty || moved) {
          for (let i = 0; i < n; i++) {
            const s = toScene(t.buffer.get(i, tmp), cfg);
            arr[3 * i] = s[0] - anchor[0];
            arr[3 * i + 1] = s[1] - anchor[1];
            arr[3 * i + 2] = s[2] - anchor[2];
          }
          t.dirty = false;
        }
        const s = toScene(p, cfg);
        arr[3 * n] = s[0] - anchor[0];
        arr[3 * n + 1] = s[1] - anchor[1];
        arr[3 * n + 2] = s[2] - anchor[2];
        t.line.position.set(anchor[0], anchor[1], anchor[2]);
        t.line.geometry.setDrawRange(0, n + 1);
        attr.needsUpdate = true;
      }
    },
    clear(id) {
      for (const t of trails) {
        if (id !== undefined && t.spec.id !== id) continue;
        t.buffer.clear();
        t.dirty = true;
        t.line.geometry.setDrawRange(0, 0);
      }
    },
    setVisible(visible) {
      group.visible = visible;
    },
  };
}
