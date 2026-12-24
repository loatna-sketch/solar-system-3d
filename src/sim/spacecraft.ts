import type { Vec3 } from './kepler';

/**
 * Raumsondenbahnen (ADR 0005, M8.1). Daten aus JPL Horizons (scripts/fetch-spacecraft.mjs), ekliptikal J2000, AU, AU/d, JD (TDB).
 * Ein Abschnitt hat entweder `frame: 'sun'` (Kreuzflug, heliozentrisch) oder eine Körper-id (Begegnung, planetozentrisch).
 * `r` und `v` sind flach: [x0, y0, z0, x1, …]. Benachbarte Abschnitte teilen sich den Grenzzeitpunkt (Grenze gehört zum späteren Abschnitt).
 */
export interface TrackSection {
  frame: string;
  t: number[];
  r: number[];
  v: number[];
}

export interface SpacecraftTrack {
  id: string;
  sections: TrackSection[];
}

export interface TrackSample {
  frame: string;
  r: Vec3;
  v: Vec3;
  /** Index des Abschnitts in `track.sections` */
  section: number;
}

/** Heliozentrische Position (AU) eines Körpers zum Zeitpunkt jd, z. B. die Kepler-Position aus `heliocentricPositions` */
export type PlanetPosition = (bodyId: string, jd: number) => Vec3;

const AU_KM = 149_597_870.7;
export const C_KM_S = 299_792.458;
const DAY_S = 86_400;
/** Obergrenze der ausblendenden Anschlusskorrektur (Tage) */
const MAX_BLEND_DAYS = 365;

/** Kubische Hermite-Interpolation zwischen (t0, r0, v0) und (t1, r1, v1); gibt Position und Ableitung bei t zurück (Zeit in Tagen, v in AU/d) */
export function hermite(t0: number, r0: Vec3, v0: Vec3, t1: number, r1: Vec3, v1: Vec3, t: number): { r: Vec3; v: Vec3 } {
  const h = t1 - t0;
  const s = (t - t0) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  const d00 = (6 * s2 - 6 * s) / h;
  const d10 = (3 * s2 - 4 * s + 1) / h;
  const d01 = (-6 * s2 + 6 * s) / h;
  const d11 = (3 * s2 - 2 * s) / h;
  const r: Vec3 = [0, 0, 0];
  const v: Vec3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    r[k] = h00 * r0[k] + h10 * h * v0[k] + h01 * r1[k] + h11 * h * v1[k];
    v[k] = d00 * r0[k] + d10 * h * v0[k] + d01 * r1[k] + d11 * h * v1[k];
  }
  return { r, v };
}

/** Größter Index i mit arr[i] ≤ x (arr aufsteigend), −1 wenn x vor dem ersten Eintrag liegt */
function lastAtMost(arr: ArrayLike<number>, x: number): number {
  let lo = 0;
  let hi = arr.length - 1;
  if (!(x >= arr[0])) return -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (arr[mid] <= x) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

const vec = (a: number[], i: number): Vec3 => [a[3 * i], a[3 * i + 1], a[3 * i + 2]];

/** Beginn und Ende der Abdeckung (JD) */
export function trackCoverage(track: SpacecraftTrack): [number, number] {
  const first = track.sections[0].t;
  const last = track.sections[track.sections.length - 1].t;
  return [first[0], last[last.length - 1]];
}

/**
 * Auswahl außerhalb der Abdeckung (M8.3): jd springt auf das nächste abgedeckte Datum (Beginn + `marginDays` bzw. Ende − `marginDays`,
 * damit die Spur noch Intervalle auf beiden Seiten hat); innerhalb bleibt jd unverändert.
 */
export function clampToCoverage(coverage: readonly [number, number], jd: number, marginDays = 1): number {
  const [start, end] = coverage;
  if (jd < start) return Math.min(start + marginDays, end);
  if (jd > end) return Math.max(end - marginDays, start);
  return jd;
}

/**
 * Rohwert der Bahn bei jd im Rahmen des Abschnitts (ohne Kepler-Anschluss); `null` vor Beginn und nach Ende.
 * Eine Abschnittsgrenze gehört zum späteren Abschnitt.
 */
export function sampleTrack(track: SpacecraftTrack, jd: number): TrackSample | null {
  const { sections } = track;
  let k = -1;
  for (let lo = 0, hi = sections.length - 1; lo <= hi; ) {
    const mid = (lo + hi) >> 1;
    if (sections[mid].t[0] <= jd) {
      k = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (k < 0) return null;
  const sec = sections[k];
  if (jd > sec.t[sec.t.length - 1]) return null;
  let i = lastAtMost(sec.t, jd);
  if (i >= sec.t.length - 1) i = sec.t.length - 2;
  const { r, v } = hermite(sec.t[i], vec(sec.r, i), vec(sec.v, i), sec.t[i + 1], vec(sec.r, i + 1), vec(sec.v, i + 1), jd);
  return { frame: sec.frame, r, v, section: k };
}

/** Versatz Δ = (Planet_Kepler + r_plan)(t) − r_helio(t) an der Grenze zwischen einem Begegnungs- und dem Kreuzflugabschnitt */
function boundaryDelta(encounter: TrackSection, encounterIndex: number, cruiseR: Vec3, t: number, planetAt: PlanetPosition): Vec3 {
  const p = planetAt(encounter.frame, t);
  const r = vec(encounter.r, encounterIndex);
  return [p[0] + r[0] - cruiseR[0], p[1] + r[1] - cruiseR[1], p[2] + r[2] - cruiseR[2]];
}

/**
 * Heliozentrische Position (AU) der Sonde bei jd oder `null` außerhalb der Abdeckung.
 * Begegnung: Planet (Kepler) + planetozentrischer Vektor. Kreuzflug: r + Δ(t); Δ schließt an die Kepler-Planetenposition an
 * den Abschnittsgrenzen an und blendet über F = min(365 d, Abschnittslänge/2) aus (ADR 0005), die Position ist an jeder Grenze stetig.
 */
export function spacecraftPosition(track: SpacecraftTrack, jd: number, planetAt: PlanetPosition): Vec3 | null {
  const s = sampleTrack(track, jd);
  if (!s) return null;
  if (s.frame !== 'sun') {
    const p = planetAt(s.frame, jd);
    return [p[0] + s.r[0], p[1] + s.r[1], p[2] + s.r[2]];
  }
  const { sections } = track;
  const sec = sections[s.section];
  const n = sec.t.length - 1;
  const t0 = sec.t[0];
  const t1 = sec.t[n];
  const F = Math.min(MAX_BLEND_DAYS, (t1 - t0) / 2);
  const out: Vec3 = [s.r[0], s.r[1], s.r[2]];
  const prev = sections[s.section - 1];
  const wPrev = prev && prev.frame !== 'sun' && F > 0 ? Math.max(0, 1 - (jd - t0) / F) : 0;
  if (wPrev > 0) {
    const d = boundaryDelta(prev, prev.t.length - 1, vec(sec.r, 0), t0, planetAt);
    for (let k = 0; k < 3; k++) out[k] += wPrev * d[k];
  }
  const next = sections[s.section + 1];
  const wNext = next && next.frame !== 'sun' && F > 0 ? Math.max(0, 1 - (t1 - jd) / F) : 0;
  if (wNext > 0) {
    const d = boundaryDelta(next, 0, vec(sec.r, n), t1, planetAt);
    for (let k = 0; k < 3; k++) out[k] += wNext * d[k];
  }
  return out;
}

/** Heliozentrische Geschwindigkeit in km/s (zentrale Differenz von `spacecraftPosition`, ±0,005 d); `null` außerhalb der Abdeckung */
export function spacecraftSpeedKmS(track: SpacecraftTrack, jd: number, planetAt: PlanetPosition): number | null {
  const dt = 0.005;
  const here = spacecraftPosition(track, jd, planetAt);
  if (!here) return null;
  const a = spacecraftPosition(track, jd - dt, planetAt);
  const b = spacecraftPosition(track, jd + dt, planetAt);
  const p0 = a ?? here;
  const p1 = b ?? here;
  const span = (a ? dt : 0) + (b ? dt : 0);
  if (span === 0) return null;
  return (Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) * AU_KM) / (span * DAY_S);
}

/** Entfernung Sonde–Erde in AU (Erde = `planetAt('earth')`); `null` außerhalb der Abdeckung */
export function earthDistanceAu(track: SpacecraftTrack, jd: number, planetAt: PlanetPosition): number | null {
  const p = spacecraftPosition(track, jd, planetAt);
  if (!p) return null;
  const e = planetAt('earth', jd);
  return Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]);
}

/** Lichtlaufzeit Sonde → Erde in Stunden; `null` außerhalb der Abdeckung */
export function lightTimeHours(track: SpacecraftTrack, jd: number, planetAt: PlanetPosition): number | null {
  const d = earthDistanceAu(track, jd, planetAt);
  return d === null ? null : (d * AU_KM) / C_KM_S / 3600;
}
