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

/** Vertices je Spur: Fenster der letzten ≤ CAPACITY Punkte, das im Puffer nach hinten wandert (Länge 2·CAPACITY + 1 inkl. Live-Vertex) */
const VERTICES = 2 * TRAIL_CAPACITY + 1;

interface Trail {
  spec: TrailSpec;
  spacing: number;
  buffer: TrailBuffer;
  line: THREE.Line;
  attr: THREE.BufferAttribute;
  /** Index des ältesten Punkts im Vertex-Puffer; Punkte liegen chronologisch in [start, start + n), danach der Live-Vertex */
  start: number;
  /** Anzahl der im Vertex-Puffer gecachten Punkte */
  n: number;
  /** Maßstab/Anker wechselte, während für diese Spur keine Position vorlag: beim nächsten Update neu abbilden */
  stale: boolean;
  /** seit dem Verbergen nicht hochgeladen: beim nächsten sichtbaren Update den ganzen Puffer übertragen */
  unsent: boolean;
  /** wiederverwendetes Update-Range-Objekt (keine Allokation pro Frame) */
  range: { start: number; count: number };
}

export interface TrailSet {
  group: THREE.Group;
  /** Punkte nachführen und die Linien aktualisieren; `positions` = heliozentrisch zur Sandbox-Sonne (AU) */
  update(jd: number, positions: ReadonlyMap<string, Vec3>, cfg: ScaleConfig, scaleStamp: number, anchor: Vec3): void;
  /** Alle Spuren leeren (Neustart), mit `id` nur die eine (Besucherstern ersetzt) */
  clear(id?: string): void;
  /** Sichtbarkeit je Spur (Sandbox, `orbits`, Objektgruppen); verborgene Spuren zeichnen weiter auf */
  setVisible(visible: (id: string) => boolean): void;
}

export function createTrails(specs: TrailSpec[]): TrailSet {
  const group = new THREE.Group();
  const trails: Trail[] = specs.map((spec) => {
    const geometry = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(new Float32Array(3 * VERTICES), 3);
    geometry.setAttribute('position', attr);
    geometry.setDrawRange(0, 0);
    const material = new THREE.LineBasicMaterial({ color: spec.color, transparent: true, opacity: TRAIL_OPACITY, depthWrite: false });
    const line = new THREE.Line(geometry, material);
    line.frustumCulled = false; // Begrenzungskugel wird nicht nachgeführt
    line.visible = false;
    group.add(line);
    return { spec, spacing: trailSpacingDays(spec.periodDays), buffer: new TrailBuffer(), line, attr, start: 0, n: 0, stale: false, unsent: false, range: { start: 0, count: 0 } };
  });

  let stamp = -1;
  let anchorX = NaN, anchorY = NaN, anchorZ = NaN;
  const pt: Vec3 = [0, 0, 0];
  const sc: Vec3 = [0, 0, 0];

  /** Vertex `i` aus einer AU-Position: Szenenkoordinate relativ zum Anker (Subtraktion in double) */
  const write = (arr: Float32Array, i: number, p: Vec3, cfg: ScaleConfig, anchor: Vec3): void => {
    toScene(p, cfg, sc);
    arr[3 * i] = sc[0] - anchor[0];
    arr[3 * i + 1] = sc[1] - anchor[1];
    arr[3 * i + 2] = sc[2] - anchor[2];
  };

  /** Alle Punkte neu abbilden (Maßstab oder Anker geändert); das Fenster beginnt wieder bei 0 */
  const rebuild = (t: Trail, cfg: ScaleConfig, anchor: Vec3): void => {
    const arr = t.attr.array as Float32Array;
    const n = t.buffer.count;
    for (let i = 0; i < n; i++) write(arr, i, t.buffer.get(i, pt), cfg, anchor);
    t.start = 0;
    t.n = n;
  };

  return {
    group,
    update(jd, positions, cfg, scaleStamp, anchor) {
      const moved = scaleStamp !== stamp || anchor[0] !== anchorX || anchor[1] !== anchorY || anchor[2] !== anchorZ;
      stamp = scaleStamp;
      anchorX = anchor[0];
      anchorY = anchor[1];
      anchorZ = anchor[2];
      for (const t of trails) {
        const p = positions.get(t.spec.id);
        if (!p) {
          if (moved) t.stale = true;
          continue;
        }
        const arr = t.attr.array as Float32Array;
        t.attr.clearUpdateRanges();
        const pushed = t.buffer.offer(jd, p, t.spacing);
        // `first` = erster zu übertragender Vertex; bei Neuaufbau und Verschieben des Fensters der ganze Puffer
        let first = -1;
        if (moved || t.stale || t.buffer.count < t.n) {
          t.stale = false;
          // Maßstab/Anker geändert (oder Spur zwischenzeitlich geleert): alles neu abbilden
          rebuild(t, cfg, anchor);
        } else if (pushed) {
          const full = t.buffer.count === t.n; // Puffer voll: der älteste Punkt fällt weg
          if (full) t.start++;
          else t.n = t.buffer.count;
          if (t.start + t.n > TRAIL_CAPACITY * 2) {
            // Ende des Puffers erreicht (alle CAPACITY Pushes): die jüngsten n − 1 Punkte nach vorn schieben
            arr.copyWithin(0, 3 * t.start, 3 * (t.start + t.n - 1));
            t.start = 0;
            write(arr, t.n - 1, p, cfg, anchor);
          } else {
            write(arr, t.start + t.n - 1, p, cfg, anchor);
            first = t.start + t.n - 1; // nur der neue Punkt (+ Live-Vertex dahinter)
          }
        } else first = t.start + t.n; // nur der Live-Vertex
        const live = t.start + t.n;
        write(arr, live, p, cfg, anchor);
        // Verborgene Linien lädt three nicht hoch: Teilbereiche gingen verloren, daher danach alles übertragen
        if (!t.line.visible) t.unsent = true;
        else if (t.unsent) {
          t.unsent = false;
          first = -1;
        }
        if (first >= 0) {
          t.range.start = 3 * first;
          t.range.count = 3 * (live - first + 1);
          t.attr.updateRanges.push(t.range);
        }
        t.line.position.set(anchor[0], anchor[1], anchor[2]);
        t.line.geometry.setDrawRange(t.start, t.n + 1);
        t.attr.needsUpdate = true;
      }
    },
    clear(id) {
      for (const t of trails) {
        if (id !== undefined && t.spec.id !== id) continue;
        t.buffer.clear();
        t.start = 0;
        t.n = 0;
        t.line.geometry.setDrawRange(0, 0);
      }
    },
    setVisible(visible) {
      for (const t of trails) t.line.visible = visible(t.spec.id);
    },
  };
}
