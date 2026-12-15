import { bodies } from '../data/bodies';
import { AU_KM, heliocentricState } from './kepler';

/**
 * N-Body-Sim (ADR 0005, M8.5): Sonne, 8 Planeten (Erde = Erde-Mond-Baryzentrum) und 5 Zwergplaneten.
 * Einheiten AU und Tage, Massen als GM (AU³/d²). Baryzentrischer Start, Kick-Drift-Kick-Leapfrog, Plummer-Glättung.
 */
export interface NBodyState {
  jd: number;
  ids: string[];
  /** GM in AU³/d² (aktuell, = baseMu · factor) */
  mu: number[];
  /** GM der Körper in AU³/d² mit Faktor 1 */
  baseMu: number[];
  /** Massefaktor je Körper (Sandbox, M8.7); Start 1 */
  factor: number[];
  /** Position (AU) und Geschwindigkeit (AU/d), je Körper 3 Werte, baryzentrisch */
  r: Float64Array;
  v: Float64Array;
}

/** Plummer-Glättung in AU; gedacht für Körper-Körper-Paare (150 000 km), nicht für nahe Vorbeiflüge von Testkörpern */
export const SOFTENING = 1e-3;
/** Maximale Schrittweite in Tagen und maximale Schrittzahl je `advance` */
export const MAX_STEP_DAYS = 0.1;
export const MAX_STEPS = 400;

const SEC_PER_DAY = 86400;
const gmToMu = (gm: number) => (gm * SEC_PER_DAY * SEC_PER_DAY) / AU_KM ** 3;

/** μ☉ in AU³/d² (2,9591220828e-4) */
export const MU_SUN = gmToMu(bodies.find((b) => b.id === 'sun')!.gm!);

/** Startzustand beim Datum jd: heliozentrisch aus den Kepler-Elementen, dann Schwerpunkt-Ort und -Impuls abgezogen. */
export function createState(jd: number): NBodyState {
  const list = bodies.filter((b) => b.gm !== undefined && (b.id === 'sun' || b.orbit));
  const n = list.length;
  const mu = list.map((b) => gmToMu(b.gm!));
  const r = new Float64Array(3 * n);
  const v = new Float64Array(3 * n);
  list.forEach((b, i) => {
    if (!b.orbit) return; // Sonne: heliozentrisch im Ursprung
    const s = heliocentricState(b.orbit, jd, MU_SUN + mu[i]);
    for (let k = 0; k < 3; k++) {
      r[3 * i + k] = s.r[k];
      v[3 * i + k] = s.v[k];
    }
  });
  const total = mu.reduce((a, b) => a + b, 0);
  for (let k = 0; k < 3; k++) {
    let cr = 0, cv = 0;
    for (let i = 0; i < n; i++) {
      cr += mu[i] * r[3 * i + k];
      cv += mu[i] * v[3 * i + k];
    }
    for (let i = 0; i < n; i++) {
      r[3 * i + k] -= cr / total;
      v[3 * i + k] -= cv / total;
    }
  }
  return { jd, ids: list.map((b) => b.id), mu, baseMu: [...mu], factor: list.map(() => 1), r, v };
}

function accelerations(mu: number[], r: Float64Array, a: Float64Array): void {
  const n = mu.length;
  a.fill(0);
  const eps2 = SOFTENING * SOFTENING;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = r[3 * j] - r[3 * i], dy = r[3 * j + 1] - r[3 * i + 1], dz = r[3 * j + 2] - r[3 * i + 2];
      const d2 = dx * dx + dy * dy + dz * dz + eps2;
      const inv3 = 1 / (d2 * Math.sqrt(d2));
      const fi = mu[j] * inv3, fj = mu[i] * inv3;
      a[3 * i] += fi * dx; a[3 * i + 1] += fi * dy; a[3 * i + 2] += fi * dz;
      a[3 * j] -= fj * dx; a[3 * j + 1] -= fj * dy; a[3 * j + 2] -= fj * dz;
    }
  }
}

let scratch = new Float64Array(0);

/**
 * Schreitet bis `targetJd` fort (auch rückwärts). n = ⌈|Δ|/0,1 d⌉ Schritte mit h = Δ/n; ab n > 400 genau 400 Schritte à ±0,1 d:
 * Die Sim hinkt dann nach, der Aufrufer setzt die Uhr auf `state.jd`. Verändert `state` und gibt es zurück.
 */
export function advance(state: NBodyState, targetJd: number): NBodyState {
  const delta = targetJd - state.jd;
  if (delta === 0) return state;
  const n = Math.ceil(Math.abs(delta) / MAX_STEP_DAYS);
  const steps = Math.min(n, MAX_STEPS);
  const h = n <= MAX_STEPS ? delta / n : Math.sign(delta) * MAX_STEP_DAYS;
  const { mu, r, v } = state;
  if (scratch.length !== r.length) scratch = new Float64Array(r.length);
  const a = scratch;
  accelerations(mu, r, a);
  for (let s = 0; s < steps; s++) {
    for (let i = 0; i < r.length; i++) {
      v[i] += 0.5 * h * a[i];
      r[i] += h * v[i];
    }
    accelerations(mu, r, a);
    for (let i = 0; i < v.length; i++) v[i] += 0.5 * h * a[i];
  }
  state.jd = n <= MAX_STEPS ? targetJd : state.jd + steps * h;
  return state;
}

/** Gesamtenergie (μ statt Masse, AU²/d²) mit dem geglätteten Potential, zu dem der Leapfrog gehört */
export function energy(state: NBodyState): number {
  const { mu, r, v } = state;
  const eps2 = SOFTENING * SOFTENING;
  let e = 0;
  for (let i = 0; i < mu.length; i++) {
    e += 0.5 * mu[i] * (v[3 * i] ** 2 + v[3 * i + 1] ** 2 + v[3 * i + 2] ** 2);
    for (let j = i + 1; j < mu.length; j++) {
      const d2 = (r[3 * j] - r[3 * i]) ** 2 + (r[3 * j + 1] - r[3 * i + 1]) ** 2 + (r[3 * j + 2] - r[3 * i + 2]) ** 2;
      e -= (mu[i] * mu[j]) / Math.sqrt(d2 + eps2);
    }
  }
  return e;
}

/** Gesamtimpuls (Σ μ·v) */
export function momentum(state: NBodyState): [number, number, number] {
  const p: [number, number, number] = [0, 0, 0];
  state.mu.forEach((m, i) => { for (let k = 0; k < 3; k++) p[k] += m * state.v[3 * i + k]; });
  return p;
}

/** Gesamtdrehimpuls (Σ μ·r × v) um den Ursprung (= Schwerpunkt beim Start; nach einer Massenänderung in der Sandbox driftet der Schwerpunkt, Σμv ≠ 0) */
export function angularMomentum(state: NBodyState): [number, number, number] {
  const L: [number, number, number] = [0, 0, 0];
  const { r, v } = state;
  state.mu.forEach((m, i) => {
    const x = r[3 * i], y = r[3 * i + 1], z = r[3 * i + 2];
    const vx = v[3 * i], vy = v[3 * i + 1], vz = v[3 * i + 2];
    L[0] += m * (y * vz - z * vy);
    L[1] += m * (z * vx - x * vz);
    L[2] += m * (x * vy - y * vx);
  });
  return L;
}

/** Position von Körper `id` relativ zur Sonne (AU) */
export function heliocentricOf(state: NBodyState, id: string): [number, number, number] {
  const i = state.ids.indexOf(id), s = state.ids.indexOf('sun');
  if (i < 0) throw new Error(`unbekannter Körper: ${id}`);
  return [0, 1, 2].map((k) => state.r[3 * i + k] - state.r[3 * s + k]) as [number, number, number];
}

/** Geschwindigkeit von Körper `id` relativ zur Sonne (AU/d) */
export function heliocentricVelocityOf(state: NBodyState, id: string): [number, number, number] {
  const i = state.ids.indexOf(id), s = state.ids.indexOf('sun');
  if (i < 0) throw new Error(`unbekannter Körper: ${id}`);
  return [0, 1, 2].map((k) => state.v[3 * i + k] - state.v[3 * s + k]) as [number, number, number];
}

/** Stufen des Massefaktors in der Sandbox (ADR 0005, M8.7) */
export const MASS_LEVELS: readonly number[] = [0, 0.1, 1, 10, 100, 1000];

/** Nächste Stufe (`dir` = ±1) ausgehend von `k`; an den Enden (×0, ×1000) bleibt sie stehen. Ein Wert zwischen den Stufen rastet zuerst ein. */
export function stepMassLevel(k: number, dir: 1 | -1): number {
  let i = 0;
  for (let j = 1; j < MASS_LEVELS.length; j++) {
    if (Math.abs(MASS_LEVELS[j] - k) < Math.abs(MASS_LEVELS[i] - k)) i = j;
  }
  return MASS_LEVELS[Math.min(MASS_LEVELS.length - 1, Math.max(0, i + dir))];
}

/** Setzt den Massefaktor von Körper `id` (auf [0, 1000] begrenzt); Orte und Geschwindigkeiten bleiben unverändert. */
export function setMassFactor(state: NBodyState, id: string, k: number): void {
  const i = state.ids.indexOf(id);
  if (i < 0) throw new Error(`unbekannter Körper: ${id}`);
  const f = Math.min(MASS_LEVELS[MASS_LEVELS.length - 1], Math.max(0, k));
  state.factor[i] = f;
  state.mu[i] = state.baseMu[i] * f;
}

/** Massefaktor von Körper `id` */
export function massFactorOf(state: NBodyState, id: string): number {
  const i = state.ids.indexOf(id);
  if (i < 0) throw new Error(`unbekannter Körper: ${id}`);
  return state.factor[i];
}

/** Besucherstern (ADR 0005, M8.8) */
export const VISITOR_ID = 'visitor';
/** Startort heliozentrisch, ekliptikal (AU) */
export const VISITOR_START_AU: readonly [number, number, number] = [-200, 15, 0];
/** Startgeschwindigkeit relativ zur Sonne (km/s) */
export const VISITOR_VELOCITY_KMS: readonly [number, number, number] = [20, 0, 0];

/** Entfernt den Besucherstern, falls vorhanden */
export function removeVisitor(state: NBodyState): void {
  const i = state.ids.indexOf(VISITOR_ID);
  if (i < 0) return;
  state.ids.splice(i, 1);
  state.mu.splice(i, 1);
  state.baseMu.splice(i, 1);
  state.factor.splice(i, 1);
  const drop = (a: Float64Array) => {
    const b = new Float64Array(a.length - 3);
    b.set(a.subarray(0, 3 * i));
    b.set(a.subarray(3 * i + 3), 3 * i);
    return b;
  };
  state.r = drop(state.r);
  state.v = drop(state.v);
}

/**
 * Fügt den Besucherstern hinzu (1 M☉, Start heliozentrisch zur Sandbox-Sonne); ein vorhandener wird ersetzt.
 * Der Gesamtimpuls ändert sich um μ·v des Sterns; der Schwerpunkt wird nicht nachgeführt (die Anzeige ist heliozentrisch).
 */
export function addVisitor(state: NBodyState): void {
  removeVisitor(state);
  const s = state.ids.indexOf('sun');
  const n = state.ids.length;
  const kms = SEC_PER_DAY / AU_KM;
  const r = new Float64Array(3 * (n + 1));
  const v = new Float64Array(3 * (n + 1));
  r.set(state.r);
  v.set(state.v);
  for (let k = 0; k < 3; k++) {
    r[3 * n + k] = state.r[3 * s + k] + VISITOR_START_AU[k];
    v[3 * n + k] = state.v[3 * s + k] + VISITOR_VELOCITY_KMS[k] * kms;
  }
  state.ids.push(VISITOR_ID);
  state.mu.push(MU_SUN);
  state.baseMu.push(MU_SUN);
  state.factor.push(1);
  state.r = r;
  state.v = v;
}
