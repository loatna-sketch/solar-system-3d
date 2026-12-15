import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bodies } from '../data/bodies';
import fixture from './__fixtures__/horizons-spacecraft.json';
import type { Vec3 } from './kepler';
import { heliocentricPositions } from './system';
import {
  clampToCoverage,
  hermite,
  lightTimeHours,
  sampleTrack,
  spacecraftPosition,
  spacecraftSpeedKmS,
  trackCoverage,
  type PlanetPosition,
  type SpacecraftTrack,
} from './spacecraft';

const DIR = new URL('../../public/data/spacecraft/', import.meta.url);
interface IndexEntry {
  id: string;
  name: string;
  startJd: number;
  endJd: number;
  encounters: { body: string; start: number; end: number; closestJd: number; closestKm: number }[];
}
const index = JSON.parse(readFileSync(new URL('index.json', DIR), 'utf8')) as { spacecraft: IndexEntry[] };
const tracks = new Map(index.spacecraft.map((s) => [s.id, JSON.parse(readFileSync(new URL(`${s.id}.json`, DIR), 'utf8')) as SpacecraftTrack]));
const track = (id: string) => tracks.get(id)!;
const entry = (id: string) => index.spacecraft.find((s) => s.id === id)!;

/** Kepler-Planetenpositionen wie in der App (heliocentricPositions, Erde = Erde) */
const planetAt: PlanetPosition = (id, jd) => heliocentricPositions(bodies, jd).get(id)!;

const norm = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const jdOfDate = (iso: string) => Date.parse(iso) / 86_400_000 + 2440587.5;
const AU_KM = 149_597_870.7;

describe('hermite', () => {
  it('ist für kubische Polynome exakt (Position und Ableitung)', () => {
    const c = [
      [0.3, -1.2, 0.5, 0.07],
      [-2, 0.4, 0.1, -0.3],
      [1, 0, -0.8, 0.2],
    ];
    const poly = (k: number, t: number) => c[k][0] + c[k][1] * t + c[k][2] * t * t + c[k][3] * t * t * t;
    const dpoly = (k: number, t: number) => c[k][1] + 2 * c[k][2] * t + 3 * c[k][3] * t * t;
    const t0 = 2.5;
    const t1 = 7.25;
    const at = (t: number): Vec3 => [poly(0, t), poly(1, t), poly(2, t)];
    const dat = (t: number): Vec3 => [dpoly(0, t), dpoly(1, t), dpoly(2, t)];
    for (const t of [t0, 3.1, 5, 6.9, t1]) {
      const h = hermite(t0, at(t0), dat(t0), t1, at(t1), dat(t1), t);
      for (let k = 0; k < 3; k++) {
        expect(h.r[k]).toBeCloseTo(at(t)[k], 12);
        expect(h.v[k]).toBeCloseTo(dat(t)[k], 12);
      }
    }
  });
});

describe('Dateien', () => {
  it('index.json nennt die 5 Fernsonden und 2 Orbiter mit Abdeckung bis höchstens 2050-01-01', () => {
    expect(index.spacecraft.map((s) => s.id)).toEqual(['voyager1', 'voyager2', 'pioneer10', 'pioneer11', 'newhorizons', 'cassini', 'juno']);
    for (const s of index.spacecraft) {
      expect(trackCoverage(track(s.id))).toEqual([s.startJd, s.endJd]);
      expect(s.endJd).toBeLessThanOrEqual(2469807.5);
    }
  });
  it('jede Datei ≤ 400 KB, zusammen ≤ 1,2 MB', () => {
    const sizes = readdirSync(DIR).map((f) => statSync(new URL(f, DIR)).size);
    for (const n of sizes) expect(n).toBeLessThanOrEqual(400 * 1024);
    expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1.2 * 1024 * 1024);
  });
  it('Abschnitte: lückenlos, Begegnungen passen zum Index, Arrays gleich lang', () => {
    for (const s of index.spacecraft) {
      const { sections } = track(s.id);
      sections.forEach((sec, k) => {
        expect(sec.r).toHaveLength(3 * sec.t.length);
        expect(sec.v).toHaveLength(3 * sec.t.length);
        if (k > 0) expect(sec.t[0]).toBe(sections[k - 1].t[sections[k - 1].t.length - 1]);
        // Kreuzflug und Begegnung wechseln sich ab
        expect(sec.frame === 'sun').toBe(k % 2 === (sections[0].frame === 'sun' ? 0 : 1));
      });
      expect(sections.filter((x) => x.frame !== 'sun').map((x) => x.frame)).toEqual(s.encounters.map((e) => e.body));
    }
  });
});

describe('Fixture (roh, ohne Anschluss)', () => {
  it('hat mindestens 12 Zeitpunkte je Sonde, Orbiter-Tour (> 1 a) mit ≥ 4 Proben', () => {
    for (const s of index.spacecraft) expect(fixture.samples.filter((x) => x.id === s.id).length).toBeGreaterThanOrEqual(12);
    for (const [id, body] of [['cassini', 'saturn'], ['juno', 'jupiter']] as const) {
      const e = entry(id).encounters.find((x) => x.body === body)!;
      expect(fixture.samples.filter((x) => x.id === id && x.jd >= e.start && x.jd <= e.end).length).toBeGreaterThanOrEqual(4);
    }
  });
  it.each(fixture.samples.map((s, i) => [`${s.id} @ ${s.jd} (${s.frame})`, i] as const))('%s', (_n, i) => {
    const s = fixture.samples[i];
    const got = sampleTrack(track(s.id), s.jd)!;
    expect(got).not.toBeNull();
    expect(got.frame).toBe(s.frame);
    const err = norm(sub(got.r, s.r as Vec3));
    if (s.frame === 'sun') {
      expect(err).toBeLessThan(2e-4);
    } else {
      const rel = err / norm(s.r as Vec3);
      expect(rel).toBeLessThan(4e-3);
    }
  });
  it('Begegnungs-Stichproben liegen auch heliozentrisch nahe (Kepler-Planet ≤ 0,03 AU daneben)', () => {
    for (const s of fixture.samples.filter((x) => x.frame !== 'sun')) {
      const p = spacecraftPosition(track(s.id), s.jd, planetAt)!;
      expect(norm(sub(p, s.helio as Vec3))).toBeLessThan(0.03);
    }
  });
});

describe('sampleTrack / Abdeckung', () => {
  it('null vor Beginn und nach Ende, Grenzen gehören dazu', () => {
    for (const s of index.spacecraft) {
      const t = track(s.id);
      expect(sampleTrack(t, s.startJd - 1e-3)).toBeNull();
      expect(sampleTrack(t, s.endJd + 1e-3)).toBeNull();
      expect(spacecraftPosition(t, s.startJd - 1, planetAt)).toBeNull();
      expect(spacecraftPosition(t, s.endJd + 1, planetAt)).toBeNull();
      expect(sampleTrack(t, s.startJd)).not.toBeNull();
      expect(sampleTrack(t, s.endJd)).not.toBeNull();
    }
  });
  it('eine Abschnittsgrenze gehört zum späteren Abschnitt', () => {
    const t = track('voyager2');
    t.sections.forEach((sec, k) => {
      if (k > 0) expect(sampleTrack(t, sec.t[0])!.section).toBe(k);
    });
  });
});

describe('Anschluss (spacecraftPosition)', () => {
  it('stetig an jeder Abschnittsgrenze (< 1e-9 AU)', () => {
    const eps = 1e-8; // Tage; |v| ≲ 0,03 AU/d → Rest ≲ 3e-10 AU
    for (const s of index.spacecraft) {
      const t = track(s.id);
      t.sections.forEach((sec, k) => {
        if (k === 0) return;
        const left = spacecraftPosition(t, sec.t[0] - eps, planetAt)!;
        const right = spacecraftPosition(t, sec.t[0], planetAt)!;
        expect(norm(sub(left, right)), `${s.id} Grenze ${k}`).toBeLessThan(1e-9);
      });
    }
  });
  it('Δ = 0 nach F: mitten im Kreuzflug gleich dem Rohwert', () => {
    const t = track('voyager2');
    const sec = t.sections[t.sections.length - 1];
    const jd = (sec.t[0] + sec.t[sec.t.length - 1]) / 2;
    const raw = sampleTrack(t, jd)!;
    expect(spacecraftPosition(t, jd, planetAt)).toEqual(raw.r);
    // kurzer Kreuzflug (Länge < 2 · 365 d): in der Mitte beide Gewichte 0
    const short = t.sections.find((x, k) => x.frame === 'sun' && k > 0 && x.t[x.t.length - 1] - x.t[0] < 730)!;
    const mid = (short.t[0] + short.t[short.t.length - 1]) / 2;
    expect(spacecraftPosition(t, mid, planetAt)).toEqual(sampleTrack(t, mid)!.r);
  });
  it('in einer Begegnung gleich Planet + planetozentrischer Vektor', () => {
    const e = entry('voyager2').encounters.find((x) => x.body === 'neptune')!;
    const p = spacecraftPosition(track('voyager2'), e.closestJd, planetAt)!;
    const raw = sampleTrack(track('voyager2'), e.closestJd)!;
    expect(raw.frame).toBe('neptune');
    expect(norm(sub(p, planetAt('neptune', e.closestJd)))).toBeCloseTo(norm(raw.r), 12);
  });
});

describe('Bekannte Ereignisse', () => {
  it('Voyager 1 am 2025-01-01: 164–166 AU, 16,8–17,2 km/s, Lichtlaufzeit ≈ 22,8 ± 0,3 h', () => {
    const jd = jdOfDate('2025-01-01T00:00:00Z');
    const t = track('voyager1');
    expect(norm(spacecraftPosition(t, jd, planetAt)!)).toBeGreaterThan(164);
    expect(norm(spacecraftPosition(t, jd, planetAt)!)).toBeLessThan(166);
    const v = spacecraftSpeedKmS(t, jd, planetAt)!;
    expect(v).toBeGreaterThan(16.8);
    expect(v).toBeLessThan(17.2);
    expect(Math.abs(lightTimeHours(t, jd, planetAt)! - 22.8)).toBeLessThan(0.3);
  });
  it('Voyager 2: größte Annäherung an Neptun 1989-08-25 ± 0,5 d bei 29 000–30 000 km', () => {
    const e = entry('voyager2').encounters.find((x) => x.body === 'neptune')!;
    expect(Math.abs(e.closestJd - jdOfDate('1989-08-25T12:00:00Z'))).toBeLessThan(0.5);
    expect(e.closestKm).toBeGreaterThan(29_000);
    expect(e.closestKm).toBeLessThan(30_000);
    // Index und Daten stimmen überein
    const raw = sampleTrack(track('voyager2'), e.closestJd)!;
    expect(Math.abs(norm(raw.r) * AU_KM - e.closestKm) / e.closestKm).toBeLessThan(0.01);
  });
  it('New Horizons: Pluto 2015-07-14 ± 0,5 d', () => {
    const e = entry('newhorizons').encounters.find((x) => x.body === 'pluto')!;
    expect(Math.abs(e.closestJd - jdOfDate('2015-07-14T12:00:00Z'))).toBeLessThan(0.5);
    expect(e.closestKm).toBeLessThan(15_000);
    expect(Math.abs(norm(sampleTrack(track('newhorizons'), e.closestJd)!.r) * AU_KM - e.closestKm) / e.closestKm).toBeLessThan(0.01);
  });
  it('Jupiter-Vorbeiflug: Voyager 1 am 1979-03-05 bei ≈ 349 000 km', () => {
    const e = entry('voyager1').encounters.find((x) => x.body === 'jupiter')!;
    expect(Math.abs(e.closestJd - jdOfDate('1979-03-05T12:00:00Z'))).toBeLessThan(0.5);
    expect(e.closestKm).toBeGreaterThan(340_000);
    expect(e.closestKm).toBeLessThan(360_000);
  });
});

describe('Orbiter (M8.4)', () => {
  /** Ankunft = kleinster planetozentrischer Abstand (km) in den ersten 40 d der Begegnung (Orbit-Insertion) */
  const arrival = (id: string, body: string) => {
    const e = entry(id).encounters.find((x) => x.body === body)!;
    let best = { jd: e.start, km: Infinity };
    for (let jd = e.start; jd <= e.start + 40; jd += 0.01) {
      const km = norm(sampleTrack(track(id), jd)!.r) * AU_KM;
      if (km < best.km) best = { jd, km };
    }
    return best;
  };
  it('Cassini: Ankunft an Saturn 2004-07-01 ± 1 d, eine Begegnung bis zum Datenende (2017)', () => {
    expect(Math.abs(arrival('cassini', 'saturn').jd - jdOfDate('2004-07-01T03:00:00Z'))).toBeLessThan(1);
    const e = entry('cassini').encounters.filter((x) => x.body === 'saturn');
    expect(e).toHaveLength(1);
    expect(e[0].end).toBe(entry('cassini').endJd);
  });
  it('Juno: Ankunft an Jupiter 2016-07-05 ± 1 d', () => {
    expect(Math.abs(arrival('juno', 'jupiter').jd - jdOfDate('2016-07-05T03:00:00Z'))).toBeLessThan(1);
  });
  it('Start bei der Erde: erster Abschnitt, ebenso die Erd-Swing-bys (Cassini 1999, Juno 2013)', () => {
    for (const id of ['cassini', 'juno']) expect(entry(id).encounters[0].body).toBe('earth');
    expect(entry('cassini').encounters.some((x) => x.body === 'earth' && Math.abs(x.closestJd - jdOfDate('1999-08-18T04:00:00Z')) < 1)).toBe(true);
    expect(entry('juno').encounters.some((x) => x.body === 'earth' && Math.abs(x.closestJd - jdOfDate('2013-10-09T19:21:00Z')) < 1)).toBe(true);
  });
  it('Vorbeiflug-Daten unter den Orbitern: Venus 1998/1999 und Jupiter 2000 bei Cassini', () => {
    const c = entry('cassini').encounters;
    expect(c.filter((x) => x.body === 'venus').map((x) => Math.round(x.closestJd - jdOfDate('1998-04-26T13:45:00Z')))).toEqual([0, 424]);
    expect(c.some((x) => x.body === 'jupiter' && Math.abs(x.closestJd - jdOfDate('2000-12-30T00:00:00Z')) < 3)).toBe(true);
  });
  it('Datendichte: die ±60-d-Fenster enthalten höchstens 400 Stützpunkte (Lesbarkeit der Orbit-Spur)', () => {
    for (const [id, body] of [['cassini', 'saturn'], ['juno', 'jupiter']] as const) {
      const sec = track(id).sections.find((x) => x.frame === body)!;
      let max = 0;
      for (let k = 0, j = 0; k < sec.t.length; k++) {
        while (sec.t[j] < sec.t[k] - 60) j++;
        let n = 0;
        for (let m = j; m < sec.t.length && sec.t[m] <= sec.t[k] + 60; m++) n++;
        max = Math.max(max, n);
      }
      expect(max).toBeLessThanOrEqual(400);
    }
  });
});

describe('clampToCoverage (M8.3)', () => {
  const cov = trackCoverage(track('voyager1'));
  it('innerhalb unverändert, davor Beginn + 1 d, danach Ende − 1 d', () => {
    const mid = (cov[0] + cov[1]) / 2;
    expect(clampToCoverage(cov, mid)).toBe(mid);
    expect(clampToCoverage(cov, cov[0] - 1000)).toBe(cov[0] + 1);
    expect(clampToCoverage(cov, cov[1] + 1000)).toBe(cov[1] - 1);
    expect(spacecraftPosition(track('voyager1'), clampToCoverage(cov, cov[1] + 1000), planetAt)).not.toBeNull();
    expect(spacecraftPosition(track('voyager1'), clampToCoverage(cov, cov[0] - 1000), planetAt)).not.toBeNull();
  });
});
