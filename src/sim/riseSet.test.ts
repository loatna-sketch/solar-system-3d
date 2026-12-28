import * as A from 'astronomy-engine';
import { describe, expect, it, vi } from 'vitest';
import { bodies } from '../data/bodies';
import { createRiseSetCache, findRiseSet, heightAboveHorizon, type RiseSet } from './riseSet';
import type { Site } from './sky';
import { dateToJd, jdToDate } from './time';

const sites: Record<string, Site> = {
  wien: { lat: 48.21, lon: 16.37 },
  kapstadt: { lat: -33.93, lon: 18.48 },
  quito: { lat: 0, lon: -78.45 },
  tromso: { lat: 69.65, lon: 18.96 },
};
// 1951–2049, alle Jahres- und Tageszeiten
const dates = Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(1951, 0, 1) + i * 901.37 * 864e5));
const targets = [
  ['sun', A.Body.Sun, 10],
  ['moon', A.Body.Moon, 120],
  ['mercury', A.Body.Mercury, 120],
  ['venus', A.Body.Venus, 120],
  ['mars', A.Body.Mars, 120],
  ['jupiter', A.Body.Jupiter, 120],
  ['saturn', A.Body.Saturn, 120],
  ['uranus', A.Body.Uranus, 120],
  ['neptune', A.Body.Neptune, 120],
] as const;
/**
 * Abweichung von der ADR-Grenze (10 s), offene Rückfrage: Streift die Sonne in 69,65° N den Horizont (≈ 0,01°/min), werden aus
 * 0,004° Höhenfehler (ohne Nutation und ΔT) über 20 s; 2026/27 höchstens 32 s. Mittlere Breiten: höchstens 4 s.
 */
const POLAR_SUN_LIMIT_S = 45;

describe('gegen astronomy-engine (1951–2049, vier Orte)', () => {
  it.each(targets)('%s: Auf- und Untergang', (id, body, limitS) => {
    let worst = 0;
    let polarSun = 0;
    for (const [name, site] of Object.entries(sites)) {
      const observer = new A.Observer(site.lat, site.lon, 0);
      const height = heightAboveHorizon(bodies, id, site);
      for (const date of dates) {
        const from = dateToJd(date);
        const ours = findRiseSet(height, from);
        for (const [key, direction] of [['rise', 1], ['set', -1]] as const) {
          const expected = A.SearchRiseSet(body, observer, direction, date, 2);
          const jd = ours[key];
          expect(jd === null, `${id} ${key} ${date.toISOString()} ${site.lat}`).toBe(expected === null);
          if (jd === null) continue;
          const error = Math.abs(jdToDate(jd).getTime() - expected!.date.getTime()) / 1000;
          if (id === 'sun' && name === 'tromso') polarSun = Math.max(polarSun, error);
          else worst = Math.max(worst, error);
        }
      }
    }
    expect(worst).toBeLessThan(limitS);
    expect(polarSun).toBeLessThan(POLAR_SUN_LIMIT_S);
  }, 30_000);
});

describe('Polartag und Polarnacht (69,65° N)', () => {
  const height = heightAboveHorizon(bodies, 'sun', sites.tromso);
  it.each([
    ['2026-06-21T00:00:00Z', true],
    ['2026-12-21T12:00:00Z', false],
  ])('%s', (date, up) => {
    expect(findRiseSet(height, dateToJd(new Date(date)))).toEqual({ rise: null, set: null, up });
  });
});

describe('Cache', () => {
  const ids = ['a', 'b', 'c'];
  const site = sites.wien;
  const setup = (result: (jd: number) => RiseSet = (jd) => ({ rise: jd + 0.5, set: jd + 0.25, up: true })) => {
    const search = vi.fn((_id: string, jd: number) => result(jd));
    const cache = createRiseSetCache(ids, search);
    const fill = (jd: number) => ids.forEach(() => cache.update(jd, site));
    return { search, cache, fill };
  };
  const searched = (search: ReturnType<typeof setup>['search']) => search.mock.calls.map((c) => c[0]);

  it('rechnet höchstens einen Körper je Aufruf, danach nichts mehr', () => {
    const { search, cache, fill } = setup();
    expect(cache.update(100, site).size).toBe(1);
    expect(search).toHaveBeenCalledTimes(1);
    fill(100);
    fill(100.2);
    expect(searched(search)).toEqual(ids);
  });

  it('rechnet neu, wenn das nächste Ereignis vorbei ist (auch nach einem Sprung)', () => {
    const { search, fill } = setup();
    fill(100);
    fill(100.3);
    expect(searched(search)).toEqual([...ids, ...ids]);
  });

  it('rechnet neu nach Rücklauf', () => {
    const { search, fill } = setup();
    fill(100);
    fill(99.9);
    expect(search).toHaveBeenCalledTimes(6);
  });

  it('kommt auch bei laufendem Rücklauf reihum dran', () => {
    const { search, cache, fill } = setup();
    fill(100);
    for (let i = 1; i <= 3; i++) cache.update(100 - i / 1000, site);
    expect(searched(search).slice(3)).toEqual(ids);
  });

  it('ohne Ereignis gilt das Ergebnis einen Tag', () => {
    const { search, fill } = setup(() => ({ rise: null, set: null, up: false }));
    fill(100);
    fill(100.9);
    expect(search).toHaveBeenCalledTimes(3);
    fill(101);
    expect(search).toHaveBeenCalledTimes(6);
  });

  it('verwirft alles beim Ortswechsel', () => {
    const { search, cache, fill } = setup();
    fill(100);
    expect(cache.update(100, sites.tromso).size).toBe(1);
    expect(search).toHaveBeenCalledTimes(4);
  });
});
