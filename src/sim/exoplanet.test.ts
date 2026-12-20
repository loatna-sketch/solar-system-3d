import { describe, expect, it } from 'vitest';
import { exoSystems, type ExoSystem } from '../data/exoplanets';
import { AU_KM, heliocentricPosition, elementsAt, type Vec3 } from './kepler';
import { refText, rowToPlanet, rowsToSystem, resolvePlanets, type ArchiveRow, blackbodyHex, equilibriumTempK, habitableZoneAu, planetType, starLuminositySun, earthDirection, innerPeriodDays, keplerSemiMajorAxisAu, radiusFromMass, resolvePlanet, systemInclinationDeg, toBodyData } from './exoplanet';

const trappist = exoSystems.find((s) => s.id === 'trappist-1')!;
const bodies = toBodyData(trappist);
const star = bodies[0];
const planets = bodies.slice(1);
const d = earthDirection(trappist);
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3) => Math.hypot(...a);
const angle = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, dot(a, b) / (norm(a) * norm(b))));
const t0 = (id: string) => trappist.planets.find((p) => p.id === id)!.t0Bjd!;
const period = (id: string) => trappist.planets.find((p) => p.id === id)!.periodDays;

/** Projektion von d auf die Bahnebene des Planeten (Normale aus I, Ω) */
function projectedEarthDirection(body: (typeof planets)[number]): Vec3 {
  const I = (body.orbit!.I[0] * Math.PI) / 180;
  const O = (body.orbit!.longNode[0] * Math.PI) / 180;
  const n: Vec3 = [Math.sin(O) * Math.sin(I), -Math.cos(O) * Math.sin(I), Math.cos(I)];
  const k = dot(d, n);
  return [d[0] - k * n[0], d[1] - k * n[1], d[2] - k * n[2]];
}

describe('toBodyData TRAPPIST-1', () => {
  it('Stern zuerst, 7 Planeten nach P sortiert', () => {
    expect(star.type).toBe('star');
    expect(planets.map((p) => p.id)).toEqual(['b', 'c', 'd', 'e', 'f', 'g', 'h'].map((l) => `trappist-1${l}`));
    expect(star.radiusKm).toBeCloseTo(0.1192 * 695_700, 3);
  });

  it('i_sys = Median = 89,778°', () => {
    expect(systemInclinationDeg(trappist.planets)).toBeCloseTo(89.778, 12);
  });

  it('Planet steht bei T0 + n·P (n = 0, ±1000) in der Bahnebene-Projektion der Erdrichtung (< 1e-6 rad)', () => {
    for (const p of planets) {
      const target = projectedEarthDirection(p);
      for (const n of [0, 1000, -1000]) {
        const pos = heliocentricPosition(p.orbit!, t0(p.id) + n * period(p.id));
        expect(angle(pos, target)).toBeLessThan(1e-6);
      }
    }
  });

  it('Bahnnormale und Erdrichtung schließen den Winkel i des Planeten ein (< 1e-9 rad)', () => {
    for (const p of planets) {
      const I = (p.orbit!.I[0] * Math.PI) / 180;
      const O = (p.orbit!.longNode[0] * Math.PI) / 180;
      const n: Vec3 = [Math.sin(O) * Math.sin(I), -Math.cos(O) * Math.sin(I), Math.cos(I)];
      const i = trappist.planets.find((q) => q.id === p.id)!.inclinationDeg!;
      expect(Math.abs(angle(n, d) - (i * Math.PI) / 180)).toBeLessThan(1e-9);
    }
  });

  it('bei T0 + P/2 hinter dem Stern (alle 7)', () => {
    for (const p of planets) {
      const pos = heliocentricPosition(p.orbit!, t0(p.id) + period(p.id) / 2);
      expect(dot(pos, d)).toBeLessThan(0);
    }
  });

  it('Transit sichtbar: a · cos i < R★ + R_p (alle 7)', () => {
    for (const src of trappist.planets) {
      const body = planets.find((p) => p.id === src.id)!;
      const aKm = src.aAu! * AU_KM;
      expect(aKm * Math.cos((src.inclinationDeg! * Math.PI) / 180)).toBeLessThan(star.radiusKm + body.radiusKm);
    }
  });

  it('Kepler III: a³/P² gegen M★ < 2 %', () => {
    for (const p of trappist.planets) {
      const k = p.aAu! ** 3 / (p.periodDays / 365.25) ** 2;
      expect(Math.abs(k / trappist.star.massSun - 1)).toBeLessThan(0.02);
    }
  });

  it('Umlaufzeit aus der L-Rate = P (rel. < 1e-9)', () => {
    for (const p of planets) {
      const rate = p.orbit!.L[1] / 36525; // °/d
      expect(Math.abs(360 / rate / period(p.id) - 1)).toBeLessThan(1e-9);
    }
  });

  it('Bahn ist eine feste Ellipse; Neigung zum Systemrahmen ≤ 0,12°; L0 normiert', () => {
    for (const p of planets) {
      const o = p.orbit!;
      expect(o.a[1] + o.e[1] + o.I[1] + o.longPeri[1] + o.longNode[1]).toBe(0);
      expect(o.I[0]).toBeLessThanOrEqual(0.12);
      expect(o.L[0]).toBeGreaterThanOrEqual(0);
      expect(o.L[0]).toBeLessThan(360);
      expect(o.longNode[0] === 0 || o.longNode[0] === 180).toBe(true);
    }
  });

  it('gebunden rotierend, Pol = Ekliptik-Nordpol', () => {
    for (const p of planets) {
      expect(p.synchronous).toBe(true);
      expect(p.pole).toEqual({ ra: 270, dec: 66.5607 });
      expect(p.rotation.rate).toBeCloseTo(360 / period(p.id), 12);
    }
  });

  it('startet mit P_innen', () => {
    expect(innerPeriodDays(trappist)).toBe(1.510826);
  });
});

describe('Defaults', () => {
  const sys: ExoSystem = {
    id: 'x',
    name: 'X',
    source: 'test',
    star: { radiusSun: 1, massSun: 1, teffK: 5772 },
    planets: [
      { id: 'x1', name: 'X 1', periodDays: 365.25, massEarth: 1, inclinationDeg: 88 },
      { id: 'x2', name: 'X 2', periodDays: 4 * 365.25, radiusEarth: 3, inclinationDeg: 90 },
      { id: 'x3', name: 'X 3', periodDays: 10 * 365.25, massEarth: 317.8 },
    ],
  };

  it('e fehlt → 0 und estimated; a fehlt → Kepler III; R aus Masse', () => {
    const p = resolvePlanet(sys, sys.planets[0]);
    expect(p.e).toBe(0);
    expect(p.estimated).toContain('e');
    expect(p.estimated).toContain('radiusEarth');
    expect(p.aAu).toBeCloseTo(1, 12);
    expect(p.radiusEarth).toBeCloseTo(1, 12);
    expect(p.positionEstimated).toBe(true);
  });

  it('i fehlt → i_sys (Median 89), geschätzt', () => {
    const p = resolvePlanet(sys, sys.planets[2]);
    expect(p.inclinationDeg).toBe(89);
    expect(p.estimated).toContain('inclinationDeg');
    expect(resolvePlanet(sys, sys.planets[1]).estimated).not.toContain('inclinationDeg');
  });

  it('Chen & Kipping: 1 M⊕ → 1 R⊕, 317,8 M⊕ → 11,2 R⊕, stetig bei 2,04 M⊕', () => {
    expect(radiusFromMass(1)).toBeCloseTo(1, 12);
    expect(radiusFromMass(317.8)).toBe(11.2);
    expect(Math.abs(radiusFromMass(2.04 + 1e-9) - radiusFromMass(2.04))).toBeLessThan(1e-3);
  });

  it('ohne Systemrahmen-i → 90°; Kepler III für 1 AU', () => {
    expect(systemInclinationDeg([{ id: 'a', name: 'a', periodDays: 1, massEarth: 1 }])).toBe(90);
    expect(keplerSemiMajorAxisAu(365.25, 1)).toBeCloseTo(1, 12);
  });

  it('weder Radius noch Masse → Fehler', () => {
    expect(() => resolvePlanet(sys, { id: 'z', name: 'z', periodDays: 1 })).toThrow();
  });

  it('Phase ohne t0: Konjunktion bei J2000; mit Periastron: M = 0', () => {
    const noT0 = toBodyData({ ...sys, planets: [sys.planets[0]] })[1];
    expect(elementsAt(noT0.orbit!, 2451545).M).toBeCloseTo(0, 9); // e = 0, ω = 90°: M_tr = 0
    const peri = toBodyData({ ...sys, planets: [{ ...sys.planets[0], tPeriBjd: 2457000, e: 0.3, omegaDeg: 40 }] })[1];
    expect(elementsAt(peri.orbit!, 2457000).M).toBeCloseTo(0, 9);
  });

  it('exzentrisch (e = 0,3, ω = 40°, i über und unter i_sys): bei t0 in der projizierten Erdrichtung, r nach der Bahngleichung', () => {
    const t0Bjd = 2457000.5;
    const mk = (id: string, i: number) => ({ id, name: id, periodDays: 30, t0Bjd, aAu: 0.2, e: 0.3, omegaDeg: 40, inclinationDeg: i, radiusEarth: 1 });
    const ecc: ExoSystem = { ...sys, planets: [mk('lo', 88), mk('mid', 89), mk('hi', 90)] };
    const dd = earthDirection(ecc);
    for (const b of toBodyData(ecc).slice(1)) {
      const I = (b.orbit!.I[0] * Math.PI) / 180;
      const O = (b.orbit!.longNode[0] * Math.PI) / 180;
      const n: Vec3 = [Math.sin(O) * Math.sin(I), -Math.cos(O) * Math.sin(I), Math.cos(I)];
      const k = dot(dd, n);
      const proj: Vec3 = [dd[0] - k * n[0], dd[1] - k * n[1], dd[2] - k * n[2]];
      const pos = heliocentricPosition(b.orbit!, t0Bjd);
      expect(angle(pos, proj)).toBeLessThan(1e-6);
      const r = (0.2 * (1 - 0.09)) / (1 + 0.3 * Math.cos((50 * Math.PI) / 180));
      expect(norm(pos)).toBeCloseTo(r, 9);
    }
  });
});

describe('Look: Farbe, T_eq, Typ, habitable Zone (M9.2)', () => {
  const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const near = (h: string, ref: string) => hex(h).forEach((v, i) => expect(Math.abs(v - hex(ref)[i])).toBeLessThanOrEqual(2));

  it('Helland-Stützwerte', () => {
    near(blackbodyHex(2566), '#ffa24c');
    near(blackbodyHex(5772), '#fff2e6');
    near(blackbodyHex(10000), '#cadaff');
  });

  it('T_eq: TRAPPIST-1 b 398 K, e 250 K, Erde 278 K (± 3)', () => {
    const teq = (id: string) => equilibriumTempK(trappist.star.teffK, trappist.star.radiusSun, resolvePlanet(trappist, trappist.planets.find((p) => p.id === id)!).aAu);
    expect(Math.abs(teq('trappist-1b') - 398)).toBeLessThan(3);
    expect(Math.abs(teq('trappist-1e') - 250)).toBeLessThan(3);
    expect(Math.abs(equilibriumTempK(5772, 1, 1) - 278)).toBeLessThan(3);
  });

  it('Typ nach Radius an den Grenzen', () => {
    expect([1.59, 1.6, 5.99, 6].map(planetType)).toEqual(['rocky', 'neptune', 'neptune', 'giant']);
  });

  it('HZ Sonne 0,950/1,676 AU (± 0,005)', () => {
    const hz = habitableZoneAu(5772, 1);
    expect(Math.abs(hz.inner - 0.95)).toBeLessThan(0.005);
    expect(Math.abs(hz.outer - 1.676)).toBeLessThan(0.005);
  });

  it('HZ TRAPPIST-1 0,0246/0,0498 AU (± 0,001); e, f, g innen, d und h außen', () => {
    const hz = habitableZoneAu(trappist.star.teffK, starLuminositySun(trappist.star));
    expect(Math.abs(hz.inner - 0.0246)).toBeLessThan(0.001);
    expect(Math.abs(hz.outer - 0.0498)).toBeLessThan(0.001);
    const inside = (id: string) => {
      const a = resolvePlanet(trappist, trappist.planets.find((p) => p.id === id)!).aAu;
      return a >= hz.inner && a <= hz.outer;
    };
    expect(['e', 'f', 'g'].map((l) => inside(`trappist-1${l}`))).toEqual([true, true, true]);
    expect(['d', 'h'].map((l) => inside(`trappist-1${l}`))).toEqual([false, false]);
  });
});

describe('Weitere Systeme aus dem Archiv (M9.4)', () => {
  const row: ArchiveRow = {
    hostname: 'KOI-351', pl_name: 'KOI-351 d', pl_letter: 'd', pl_orbper: 59.73667, pl_orbsmax: 0.32, pl_orbeccen: null, pl_orblper: null,
    pl_orbincl: 89.71, pl_tranmid: 2454991.9656, pl_orbtper: null, pl_rade: 2.87, pl_bmasse: null, st_teff: 6080, st_rad: 1.2, st_mass: 1.2,
    st_lum: null, sy_dist: 848.254, pl_refname: '<a refstr=X href=https://x target=ref>Cabrera &amp; Co. 2014 </a>',
  };

  it('rowToPlanet: Fixture-Zeile, Anzeigename, Quelle; Lücken bleiben null (Defaults erst in resolvePlanet)', () => {
    const p = rowToPlanet(row, 'Kepler-90')!;
    expect(p).toMatchObject({ id: 'kepler-90-d', name: 'Kepler-90 d', periodDays: 59.73667, aAu: 0.32, inclinationDeg: 89.71, t0Bjd: 2454991.9656, radiusEarth: 2.87, source: 'Cabrera & Co. 2014' });
    expect(p.e).toBeNull();
    const sys: ExoSystem = { id: 'k', name: 'K', source: '', star: { radiusSun: 1.2, massSun: 1.2, teffK: 6080 }, planets: [p] };
    const r = resolvePlanet(sys, p);
    expect(r.estimated).toEqual(['e', 'omegaDeg']);
    expect(r.positionEstimated).toBe(false);
  });

  it('refText: Entities und Link-Markup', () => {
    expect(refText('<a href=x>Su&aacute;rez Mascare&ntilde;o &amp; Co. 2025</a>')).toBe('Suárez Mascareño & Co. 2025');
    expect(refText(null)).toBeUndefined();
  });

  it('rowToPlanet: ohne Umlaufzeit oder ohne Radius und Masse → null', () => {
    expect(rowToPlanet({ ...row, pl_orbper: null })).toBeNull();
    expect(rowToPlanet({ ...row, pl_rade: null, pl_bmasse: null })).toBeNull();
    expect(rowToPlanet({ ...row, pl_rade: null, pl_bmasse: 10 })).not.toBeNull();
  });

  it('rowsToSystem: häufigster Sternwert, Radius aus L und T_eff, verworfene Planeten im Note', () => {
    const rows: ArchiveRow[] = [
      { ...row, st_rad: null, st_lum: 0.69197, st_teff: 7400 },
      { ...row, pl_name: 'KOI-351 e', pl_orbper: null, st_rad: null, st_lum: 0.69197, st_teff: 7400 },
      { ...row, pl_name: 'KOI-351 f', pl_orbper: 100, st_rad: null, st_lum: 0.69197, st_teff: 6000 },
    ];
    const { system, dropped } = rowsToSystem('x', 'X', rows)!;
    expect(dropped).toEqual(['KOI-351 e']);
    expect(system.star.teffK).toBe(7400);
    expect(system.star.radiusSun).toBeCloseTo(Math.sqrt(10 ** 0.69197) * (5772 / 7400) ** 2, 12);
    expect(system.note).toContain('KOI-351 e');
    expect(system.planets.map((p) => p.name)).toEqual(['X d', 'X f']);
    expect(rowsToSystem('x', 'X', [{ ...row, st_mass: null }])).toBeNull();
  });

  it('rowsToSystem übernimmt ra/dec (fehlend → null)', () => {
    const a = rowsToSystem('x', 'X', [{ ...row, ra: 12.5, dec: -3.25 }])!.system;
    expect([a.raDeg, a.decDeg]).toEqual([12.5, -3.25]);
    const b = rowsToSystem('x', 'X', [row])!.system;
    expect([b.raDeg, b.decDeg]).toEqual([null, null]);
  });

  /** Archivwert weicht von Kepler III ab (a = 0,48 AU, Cabrera et al. 2014, gerundet; Kepler III gibt 0,52): −7,6 % gemessen */
  const KEPLER_EXCEPTIONS: Record<string, number> = { 'kepler-90-f': 0.08 };
  const added = exoSystems.filter((s) => s.id !== 'trappist-1');
  it('Systeme: Proxima Cen, Kepler-90, 55 Cnc, HR 8799', () => {
    expect(added.map((s) => s.id)).toEqual(['proxima-cen', 'kepler-90', '55-cnc', 'hr-8799']);
  });

  for (const sys of added) {
    describe(sys.name, () => {
      const resolved = resolvePlanets(sys);
      it('Kepler III: a³/P² gegen M★ < 5 % (nur Planeten mit Archiv-a)', () => {
        for (const p of sys.planets.filter((q) => q.aAu != null)) {
          const aK = keplerSemiMajorAxisAu(p.periodDays, sys.star.massSun);
          expect(Math.abs(p.aAu! / aK - 1), `${p.name}: a=${p.aAu} aK=${aK}`).toBeLessThan(KEPLER_EXCEPTIONS[p.id] ?? 0.05);
        }
      });
      it('a wächst mit P (aufgelöst), keine NaN in den Elementen', () => {
        for (let i = 1; i < resolved.length; i++) expect(resolved[i].aAu).toBeGreaterThan(resolved[i - 1].aAu);
        for (const b of toBodyData(sys)) {
          const o = b.orbit;
          const values = [b.radiusKm, ...(o ? [...o.a, ...o.e, ...o.I, ...o.L, ...o.longPeri, ...o.longNode] : [])];
          expect(values.every(Number.isFinite)).toBe(true);
        }
        const pos = heliocentricPosition(toBodyData(sys)[1].orbit!, 0.3);
        expect(pos.every(Number.isFinite)).toBe(true);
      });
    });
  }

  it('Bahnposition geschätzt, wenn weder T0 noch Periastron mit bekanntem ω vorliegt (HR 8799; Proxima: Periastron ohne ω bei e = 0)', () => {
    const flags = (id: string) => resolvePlanets(exoSystems.find((s) => s.id === id)!).map((p) => p.positionEstimated);
    expect(flags('hr-8799')).toEqual([true, true, true]);
    expect(flags('proxima-cen')).toEqual([true, true]);
    expect(flags('kepler-90').every((f) => !f)).toBe(true);
  });

  it('TRAPPIST-1 kuratiert = Archiv (default_flag=1, 2026-12-18): P < 1e-4 d, R und M < 5 %', () => {
    const archive: Record<string, [number, number, number, number, number]> = {
      b: [1.510826, 1.116, 1.374, 0.01154, 89.728], c: [2.421937, 1.097, 1.308, 0.0158, 89.778], d: [4.049219, 0.788, 0.388, 0.02227, 89.896],
      e: [6.101013, 0.92, 0.692, 0.02925, 89.793], f: [9.20754, 1.045, 1.039, 0.03849, 89.74], g: [12.352446, 1.129, 1.321, 0.04683, 89.742],
      h: [18.772866, 0.755, 0.326, 0.06189, 89.805],
    };
    for (const [l, [P, R, M, a, i]] of Object.entries(archive)) {
      const p = trappist.planets.find((q) => q.id === `trappist-1${l}`)!;
      expect(Math.abs(p.periodDays - P)).toBeLessThan(1e-4);
      expect(Math.abs(p.radiusEarth! / R - 1)).toBeLessThan(0.05);
      expect(Math.abs(p.massEarth! / M - 1)).toBeLessThan(0.05);
      expect(Math.abs(p.aAu! - a)).toBeLessThan(1e-9);
      expect(Math.abs(p.inclinationDeg! - i)).toBeLessThan(1e-9);
    }
  });
});
