// Nächster Auf- und Untergang am flachen Horizont (ADR 0013, M16.9). Rein, ohne Three.js.
import type { BodyData } from '../data/bodies';
import type { Vec3 } from './kepler';
import { angularDiameterDeg, horizontalOf, type Site } from './sky';
import { heliocentricPositions } from './system';

/** Refraktion am Horizont (−34′) */
export const HORIZON_DEG = -34 / 60;
const STEP_DAYS = 10 / 1440;
const SEARCH_DAYS = 2;
const PRECISION_DAYS = 1 / 86_400;
/** So lange gilt ein Ergebnis höchstens: Danach kann ein neues Ereignis ins Suchfenster rücken */
const MAX_AGE_DAYS = 1;

export interface RiseSet {
  /** JD des nächsten Aufgangs bzw. Untergangs; `null`: keiner in den nächsten 2 Tagen */
  rise: number | null;
  set: number | null;
  /** beim Start der Suche über dem Horizont (entscheidet „ganztägig sichtbar/unter dem Horizont“) */
  up: boolean;
}

/**
 * Höhe über der Auf-/Untergangsschwelle in Grad, positiv = sichtbar. Sonne und Mond zählen mit dem Oberrand.
 * `bodies`: mindestens Erde, Mond (verschiebt die Erde gegen den Schwerpunkt) und der Körper selbst.
 */
export function heightAboveHorizon(bodies: readonly BodyData[], id: string, site: Site): (jd: number) => number {
  const used = bodies.filter((b) => b.id === 'earth' || b.id === 'moon' || b.id === id);
  const { radiusKm } = used.find((b) => b.id === id)!;
  const disc = id === 'sun' || id === 'moon';
  const positions = new Map<string, Vec3>();
  return (jd) => {
    heliocentricPositions(used, jd, positions);
    const [e, p] = [positions.get('earth')!, positions.get(id)!];
    const { altitudeDeg, distanceAu } = horizontalOf([p[0] - e[0], p[1] - e[1], p[2] - e[2]], jd, site);
    return altitudeDeg - HORIZON_DEG + (disc ? angularDiameterDeg(radiusKm, distanceAu) / 2 : 0);
  };
}

/** Raster von 10 min über 2 Tage, dann Bisektion auf 1 s. Sichtbarkeiten unter 10 min können fehlen. */
export function findRiseSet(height: (jd: number) => number, from: number): RiseSet {
  const up = height(from) >= 0;
  const result: RiseSet = { rise: null, set: null, up };
  let before = up;
  const steps = Math.round(SEARCH_DAYS / STEP_DAYS);
  for (let i = 1; i <= steps && (result.rise === null || result.set === null); i++) {
    const jd = from + i * STEP_DAYS;
    const now = height(jd) >= 0;
    if (now === before) continue;
    before = now;
    const key = now ? 'rise' : 'set';
    if (result[key] !== null) continue;
    let [low, high] = [jd - STEP_DAYS, jd];
    while (high - low > PRECISION_DAYS) {
      const mid = (low + high) / 2;
      if (height(mid) >= 0 === now) high = mid;
      else low = mid;
    }
    result[key] = high;
  }
  return result;
}

interface Entry {
  from: number;
  until: number;
  result: RiseSet;
}

export interface RiseSetCache {
  /**
   * Je Aufruf höchstens eine Suche: zuerst Körper ohne Ergebnis, dann abgelaufene (Ereignis vorbei, Rücklauf oder Sprung
   * zurück, Ortswechsel). Bis dahin bleibt das alte Ergebnis stehen; nach einem Ortswechsel keines.
   */
  update(jd: number, site: Site): ReadonlyMap<string, RiseSet>;
}

export function createRiseSetCache(
  ids: readonly string[],
  search: (id: string, jd: number, site: Site) => RiseSet,
): RiseSetCache {
  const entries = new Map<string, Entry>();
  const results = new Map<string, RiseSet>();
  let place = '';
  let next = 0;
  const stale = (e: Entry, jd: number) => jd < e.from || jd >= e.until;
  return {
    update(jd, site) {
      const key = `${site.lat}|${site.lon}`;
      if (key !== place) {
        place = key;
        entries.clear();
        results.clear();
      }
      let id = ids.find((i) => !entries.has(i));
      // reihum, damit beim laufenden Rücklauf nicht immer derselbe Körper drankommt
      for (let k = 0; id === undefined && k < ids.length; k++) {
        const candidate = ids[(next + k) % ids.length];
        if (stale(entries.get(candidate)!, jd)) {
          id = candidate;
          next = (next + k + 1) % ids.length;
        }
      }
      if (id !== undefined) {
        const result = search(id, jd, site);
        entries.set(id, { from: jd, until: Math.min(result.rise ?? Infinity, result.set ?? Infinity, jd + MAX_AGE_DAYS), result });
        results.set(id, result);
      }
      return results;
    },
  };
}
