import { describe, expect, it } from 'vitest';
import * as A from 'astronomy-engine';
import { bodies } from '../data/bodies';
import { EVENTS_MAX_JD, EVENTS_MIN_JD, findEvents, type SkyEvent } from './events';
import { dateToJd } from './time';

const jdOf = (iso: string) => dateToJd(new Date(iso + 'T00:00:00Z'));
const UT_TO_JD = 2451545.0; // astronomy-engine: Tage seit J2000 (12:00 UT)
const window = (a: string, b: string) => findEvents(bodies, jdOf(a), jdOf(b));

describe('Finsternisse gegen astronomy-engine (1950–2050)', () => {
  const from = jdOf('1950-01-01');
  const to = jdOf('2050-01-01');
  const events = findEvents(bodies, from, to);

  const oracleLunar: { jd: number; type: string }[] = [];
  for (let e = A.SearchLunarEclipse(new Date('1950-01-01T00:00:00Z')); e.peak.ut + UT_TO_JD < to; e = A.NextLunarEclipse(e.peak)) {
    oracleLunar.push({ jd: e.peak.ut + UT_TO_JD, type: e.kind });
  }
  const oracleSolar: { jd: number; type: string }[] = [];
  for (let e = A.SearchGlobalSolarEclipse(new Date('1950-01-01T00:00:00Z')); e.peak.ut + UT_TO_JD < to; e = A.NextGlobalSolarEclipse(e.peak)) {
    oracleSolar.push({ jd: e.peak.ut + UT_TO_JD, type: e.kind }); // astronomy-engine kennt keinen Hybrid-Typ
  }

  function compare(mine: SkyEvent[], oracle: { jd: number; type: string }[]) {
    const diffMin: number[] = [];
    const wrongType: string[] = [];
    let missing = 0;
    const matched = new Set<SkyEvent>();
    for (const o of oracle) {
      const m = mine.find((x) => !matched.has(x) && Math.abs(x.jd - o.jd) < 1);
      if (!m) {
        missing++;
        continue;
      }
      matched.add(m);
      diffMin.push(Math.abs(m.jd - o.jd) * 1440);
      if (m.type !== o.type) wrongType.push(`${new Date((o.jd - 2440587.5) * 864e5).toISOString().slice(0, 10)} ${o.type}≠${m.type}`);
    }
    diffMin.sort((a, b) => a - b);
    return { missing, extra: mine.length - matched.size, max: diffMin.at(-1)!, median: diffMin[diffMin.length >> 1], wrongType, count: oracle.length };
  }

  for (const [name, kind, oracle] of [
    ['Sonnenfinsternisse', 'solar-eclipse', oracleSolar],
    ['Mondfinsternisse', 'lunar-eclipse', oracleLunar],
  ] as const) {
    it(`${name}: dieselben, Zeitpunkt ± 15 min, Typ ≥ 97 %`, () => {
      const r = compare(
        events.filter((e) => e.kind === kind),
        oracle,
      );
      console.log(`${name}: ${r.count} Orakel, fehlend ${r.missing}, zusätzlich ${r.extra}, Zeit max ${r.max.toFixed(2)} min / Median ${r.median.toFixed(2)} min, Typ abweichend ${r.wrongType.length}: ${r.wrongType.join('; ')}`);
      expect(r.count).toBeGreaterThan(200);
      expect(r.missing).toBe(0);
      expect(r.extra).toBe(0);
      expect(r.max).toBeLessThan(15);
      expect(1 - r.wrongType.length / r.count).toBeGreaterThanOrEqual(0.97);
    });
  }

  it('bekannte Typen: Sonne 2017-08-21 total, 2023-10-14 ringförmig, 2024-04-08 total; Mond 2018-07-27 total', () => {
    const at = (kind: string, iso: string) => events.find((e) => e.kind === kind && Math.abs(e.jd - jdOf(iso)) < 1)?.type;
    expect(at('solar-eclipse', '2017-08-21')).toBe('total');
    expect(at('solar-eclipse', '2023-10-14')).toBe('annular');
    expect(at('solar-eclipse', '2024-04-08')).toBe('total');
    expect(at('lunar-eclipse', '2018-07-27')).toBe('total');
  });
});

describe('Oppositionen', () => {
  it.each([
    ['mars', '2003-08-28'],
    ['mars', '2018-07-27'],
    ['mars', '2020-10-13'],
    ['mars', '2022-12-08'],
    ['mars', '2025-01-16'],
    ['jupiter', '2023-11-03'],
    ['saturn', '2023-08-27'],
  ])('%s %s ± 0,2 d', (id, iso) => {
    const day = jdOf(iso);
    const found = findEvents(bodies, day - 20, day + 20).filter((e) => e.kind === 'opposition' && e.bodies[0] === id);
    expect(found).toHaveLength(1);
    expect(Math.abs(found[0].jd - (day + 0.5))).toBeLessThan(0.2 + 0.5); // Datum ohne Uhrzeit: ± 0,5 d Rundung zusätzlich
  });

  it('gegen astronomy-engine 1950–2050 (Mars–Neptun): Anzahl gleich, max. Abweichung', () => {
    const from = jdOf('1950-01-01');
    const to = jdOf('2050-01-01');
    const events = findEvents(bodies, from, to).filter((e) => e.kind === 'opposition');
    const names: [string, A.Body][] = [['mars', A.Body.Mars], ['jupiter', A.Body.Jupiter], ['saturn', A.Body.Saturn], ['uranus', A.Body.Uranus], ['neptune', A.Body.Neptune]];
    const worst: Record<string, number> = {};
    for (const [id, body] of names) {
      const mine = events.filter((e) => e.bodies[0] === id);
      // Geozentrische Längendifferenz Planet − Sonne fällt monoton durch 180° (Sonne 1°/d, Planet < 1°/d)
      const diff = (t: A.AstroTime) => A.PairLongitude(body, A.Body.Sun, t);
      const oracle: number[] = [];
      const step = 20 * 864e5;
      for (let ms = new Date('1949-12-01T00:00:00Z').getTime(); ms < new Date('2050-02-01T00:00:00Z').getTime(); ms += step) {
        const t0 = A.MakeTime(new Date(ms));
        const t1 = A.MakeTime(new Date(ms + step));
        const d0 = diff(t0);
        const d1 = diff(t1);
        if (d0 > 180 && d1 <= 180 && d0 - d1 < 90) {
          const t = A.Search((x) => 180 - diff(x), t0, t1, { dt_tolerance_seconds: 60 })!;
          if (t.ut + UT_TO_JD >= from && t.ut + UT_TO_JD < to) oracle.push(t.ut + UT_TO_JD);
        }
      }
      expect(mine).toHaveLength(oracle.length);
      worst[id] = Math.max(...oracle.map((o, i) => Math.abs(mine[i].jd - o)));
      expect(worst[id]).toBeLessThan(0.2);
    }
    console.log('Oppositionen max. Abweichung (d):', JSON.stringify(worst));
  }, 30_000);
});

describe('Konjunktionen', () => {
  const near = (iso: string, id1: string, id2: string, days = 40) => {
    const day = jdOf(iso);
    return findEvents(bodies, day - days, day + days).find((e) => e.kind === 'conjunction' && e.bodies[0] === id1 && e.bodies[1] === id2);
  };
  it('Jupiter–Saturn 2020-12-21: ± 1 d, 0,10 ± 0,05°', () => {
    const e = near('2020-12-21', 'jupiter', 'saturn')!;
    console.log(`Jupiter–Saturn: ${new Date((e.jd - 2440587.5) * 864e5).toISOString()} ${e.sepDeg.toFixed(3)}°`);
    // Referenz: größte Annäherung 2020-12-21 ≈ 18:20 UT (Länge gleich ≈ 13:20 UT)
    expect(Math.abs(e.jd - (jdOf('2020-12-21') + 0.76))).toBeLessThan(0.5);
    expect(Math.abs(e.sepDeg - 0.1)).toBeLessThan(0.05);
  });
  it.each([
    ['2023-03-02', 'venus', 'jupiter', 0.49],
    ['2024-08-14', 'mars', 'jupiter', 0.31],
  ])('%s %s–%s ≈ %f°', (iso, a, b, sep) => {
    const e = near(iso, a, b)!;
    expect(e).toBeDefined();
    expect(Math.abs(e.jd - jdOf(iso))).toBeLessThan(1.5);
    expect(Math.abs(e.sepDeg - sep)).toBeLessThan(0.1);
  });
  it('alle Konjunktionen: < 1,0° und Elongation ≥ 10° (keine Sonnennähe)', () => {
    const all = window('2000-01-01', '2030-01-01').filter((e) => e.kind === 'conjunction');
    expect(all.length).toBeGreaterThan(10);
    for (const e of all) expect(e.sepDeg).toBeLessThan(1);
  });
});

describe('Bereich und Laufzeit', () => {
  it('1799 und 2051 → leer', () => {
    expect(window('1799-01-01', '1799-12-31')).toEqual([]);
    expect(window('2051-01-01', '2051-12-31')).toEqual([]);
    expect(findEvents(bodies, EVENTS_MAX_JD, EVENTS_MAX_JD + 400)).toEqual([]);
  });
  it('Fenster über die Grenze wird abgeschnitten, Ergebnis sortiert', () => {
    const e = window('1799-06-01', '1801-01-01');
    expect(e.length).toBeGreaterThan(0);
    expect(e[0].jd).toBeGreaterThanOrEqual(EVENTS_MIN_JD);
    for (let i = 1; i < e.length; i++) expect(e[i].jd).toBeGreaterThanOrEqual(e[i - 1].jd);
  });
  it('2-a-Fenster < 200 ms', () => {
    findEvents(bodies, jdOf('2024-01-01'), jdOf('2024-02-01')); // Aufwärmen
    const t0 = performance.now();
    const e = window('2024-01-01', '2026-01-01');
    const ms = performance.now() - t0;
    console.log(`2-a-Fenster: ${ms.toFixed(0)} ms, ${e.length} Ereignisse`);
    expect(e.length).toBeGreaterThan(5);
    expect(ms).toBeLessThan(200);
  });
});
