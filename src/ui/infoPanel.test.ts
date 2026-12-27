import { describe, expect, it } from 'vitest';
import { bodies, cometToBody, comets } from '../data/bodies';
import { heliocentricPositions } from '../sim/system';
import { JD_J2000 } from '../sim/time';
import { asteroidRadiusKm } from '../sim/belt';
import { readFileSync } from 'node:fs';
import { clampToCoverage, trackCoverage, lightTimeHours, spacecraftPosition, spacecraftSpeedKmS, type PlanetPosition, type SpacecraftTrack } from '../sim/spacecraft';
import { exoSystems, type ExoSystem } from '../data/exoplanets';
import { toBodyData } from '../sim/exoplanet';
import { HINTS, LAUNCH_DATES, exoRows, formatLightYears, formatYear, craftRows, encounterLabel, formatDate, formatDistance, formatDuration, formatPeriod, formatSig, infoRows, infoTitle, sandboxRows, satelliteInfo, satelliteRows } from './infoPanel';
import type { ElementSatellite, TrackSatellite, SatelliteEntry } from '../sim/satellites';

const positions = heliocentricPositions(bodies, JD_J2000);
const byId = (id: string) => bodies.find((b) => b.id === id)!;
const rows = (id: string) => Object.fromEntries(infoRows(byId(id), positions, bodies).map((r) => [r.key, r.value]));
const NB = ' ';

describe('Format', () => {
  it('signifikante Stellen mit Komma und Tausendergruppen', () => {
    expect(formatSig(1.00000261)).toBe('1,00');
    expect(formatSig(365.2564, 5)).toBe('365,26');
    expect(formatSig(23.9345, 4)).toBe('23,93');
    expect(formatSig(384400)).toBe(`384${NB}000`);
    expect(formatSig(0.0549)).toBe('0,0549');
    expect(formatSig(0.99996)).toBe('1,00'); // Übertrag
    expect(formatDuration(4.1665)).toBe('100,0 h');
  });
  it('Entfernung: < 0,01 AU in km', () => {
    expect(formatDistance(0.00257)).toBe(`384${NB}000 km`);
    expect(formatDistance(5.2)).toBe('5,20 AU');
  });
  it('Umlaufzeit in d, ab 2 a in Jahren; Dauer in h, ab 100 h in d', () => {
    expect(formatPeriod(88)).toBe('88,00 d');
    expect(formatPeriod(4332.6)).toBe('11,86 a');
    expect(formatDuration(0.99727)).toBe('23,93 h');
    expect(formatDuration(243.02)).toBe('243,0 d');
  });
});

describe('infoRows Komet (M10.4)', () => {
  const cometBodies = comets.map(cometToBody);
  const all = [...bodies, ...cometBodies];
  const halley = cometBodies.find((b) => b.id === 'halley')!;
  const at = (jd: number) => Object.fromEntries(infoRows(halley, heliocentricPositions(all, jd), all, undefined, jd).map((r) => [r.key, r.value]));

  it('Halley: Typ, „Kern ≈ 5,5 km“, Perihel 09.02.1986, Schweif, genäherte Bahn, kein Sterntag', () => {
    const r = at(2446470.96 + 100); // 100 Tage nach dem Perihel
    expect(r.type).toBe('Komet');
    expect(infoRows(halley, positions, all, undefined, 2446570).find((x) => x.key === 'radius')).toMatchObject({ label: 'Kern', value: '≈ 5,5 km' });
    expect(r.perihelionLast).toBe('09.02.1986');
    expect(r.perihelionNext).toBe('11.02.2062'); // P = a^1,5 = 76,1 a der festen Ellipse (genähert, real 28.07.2061)
    expect(r.tail).toMatch(/^≈ .* AU$/);
    expect(r.orbit).toBe('Elemente zum Perihel 1986 (genähert)');
    expect(r.day).toBeUndefined();
  });
  it('nächstes Perihel vor dem Referenz-Perihel: das Referenz-Perihel, kein letztes', () => {
    expect(at(2446470.96 - 1000).perihelionNext).toBe('09.02.1986');
    expect(at(2446470.96 - 1000).perihelionLast).toBe('–');
  });
  it('ab 5 AU kein Schweif', () => {
    expect(at(2446470.96 + 365.25 * 10).tail).toBe('kein Schweif');
  });
});

describe('infoRows', () => {
  it('Erde: Planet, Umlaufzeit 365,3 d, Sterntag 23,93 h, keine Entfernung zur Erde', () => {
    const r = rows('earth');
    expect(r.type).toBe('Planet');
    expect(r.period).toBe('365,3 d'); // 4 signifikante Stellen
    expect(r.day).toBe('23,93 h');
    expect(r.sun).toBe('0,983 AU'); // Perihelnähe zu J2000
    expect(r.earth).toBeUndefined();
    expect(r.a).toBe('1,00 AU');
  });
  it('Mond: „Mond von Erde“, gebunden, Entfernung Sonne über den Elternkörper, Erde in km, a in km', () => {
    const r = rows('moon');
    expect(r.type).toBe('Mond von Erde');
    expect(r.day).toBe('gebunden');
    expect(r.earth).toMatch(/km$/);
    expect(r.a).toMatch(/km$/);
    expect(r.period).toBe('27,32 d');
    const earth = positions.get('earth')!;
    expect(r.sun).toBe(formatDistance(Math.hypot(earth[0], earth[1], earth[2])));
  });
  it('Venus: rückläufig', () => {
    expect(rows('venus').day).toBe('243,0 d, rückläufig');
  });
  it('Sonne: nur Typ und Radius', () => {
    const r = infoRows(byId('sun'), positions, bodies);
    expect(r.map((x) => x.key)).toEqual(['type', 'radius']);
    expect(r[0].value).toBe('Stern');
  });
  it('Jupiter: Umlaufzeit in Jahren', () => {
    expect(rows('jupiter').period).toBe('11,86 a');
  });
  it('Asteroid: „geschätzt“ mit H, Titel mit Nummer und Name, keine Sterntag-Zeile', () => {
    const H = 3.25;
    const body = { ...byId('ceres'), id: 'asteroid-focus', name: 'Vesta', radiusKm: asteroidRadiusKm(H), rotation: { w0: 0, rate: 0 } };
    delete (body as { parent?: string }).parent;
    const pos = new Map(positions);
    pos.set(body.id, [2.2, 0, 0]);
    const info = { num: 4, name: 'Vesta', H };
    const r = Object.fromEntries(infoRows(body, pos, bodies, info).map((x) => [x.key, x.value]));
    expect(r.type).toBe('Asteroid');
    expect(r.radius).toMatch(/^≈ \d+ km \(geschätzt, H 3,25\)$/);
    expect(r.day).toBeUndefined();
    expect(infoTitle(body, info)).toBe('4 Vesta');
    expect(infoTitle(body, { num: 7, name: '', H: 6 })).toBe('7');
  });
});

describe('Sterntag nur mit belegter Rotationsperiode (M15.4)', () => {
  // Zahlenwert nur für Körper mit belegter Periode (IAU WGCCRE; Eris, Haumea, Makemake: Quellen in ADR 0003); neue Körper hier bewusst ergänzen
  const MEASURED = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'ceres', 'pluto', 'eris', 'haumea', 'makemake', 'himalia', 'phoebe', 'nereid'];
  const day = (id: string) => infoRows(byId(id), positions, bodies).find((r) => r.key === 'day')?.value;

  it('Zahlenwert genau für die belegten Körper, sonst „gebunden“, „chaotisch“ oder keine Zeile', () => {
    const numeric = bodies.filter((b) => /\d/.test(day(b.id) ?? '')).map((b) => b.id);
    expect(numeric).toEqual(MEASURED);
  });

  it('ungebundene Monde: Dysnomia keine Zeile, Hyperion, Nix, Hydra „chaotisch“', () => {
    expect(day('dysnomia')).toBeUndefined();
    for (const id of ['hyperion', 'nix', 'hydra']) expect(day(id), id).toBe('chaotisch');
  });

  // Perioden in Stunden laut Quelle (ADR 0003)
  it.each([
    ['himalia', 7.7819],
    ['phoebe', 9.27365],
    ['nereid', 11.594],
  ])('%s: Periode %f h wie in der Quelle, rechtläufig', (id, hours) => {
    expect((360 / byId(id).rotation.rate) * 24).toBeCloseTo(hours, 5);
    expect(day(id)).not.toContain('rückläufig');
  });

  it('jeder ungebundene Mond mit Periode oder „chaotisch“ nennt eine Quelle', () => {
    for (const b of bodies.filter((x) => x.type === 'moon' && !x.synchronous && x.spin !== 'unknown')) {
      expect(b.spinSource, b.id).toMatch(/^\S.*(,| zitiert nach) https:\/\/(en\.wikipedia\.org|science\.nasa\.gov)\/\S+$/);
    }
  });

  it('jeder Mond ist gebunden, belegt oder als ohne belegte Periode markiert', () => {
    for (const b of bodies.filter((x) => x.type === 'moon')) expect(!!b.synchronous !== !!(b.spin || b.spinSource), b.id).toBe(true);
  });
});

describe('Info-Zeilen einer Raumsonde (M8.3)', () => {
  const voyager1 = JSON.parse(readFileSync(new URL('../../public/data/spacecraft/voyager1.json', import.meta.url), 'utf8')) as SpacecraftTrack;
  const planetAt: PlanetPosition = (id, jd) => heliocentricPositions(bodies, jd).get(id)!;
  const jd = Date.parse('2025-01-01T00:00:00Z') / 86_400_000 + 2440587.5;

  it('Voyager 1 2025: Lichtlaufzeit ≈ 22,8 ± 0,3 h, Zeilen und Formate', () => {
    const p = spacecraftPosition(voyager1, jd, planetAt)!;
    const light = lightTimeHours(voyager1, jd, planetAt)!;
    expect(Math.abs(light - 22.8)).toBeLessThan(0.3);
    const r = Object.fromEntries(
      craftRows({
        id: 'voyager1',
        name: 'Voyager 1',
        startJd: 2443392.125,
        sunAu: Math.hypot(...p),
        earthAu: 165.5,
        lightHours: light,
        speedKmS: spacecraftSpeedKmS(voyager1, jd, planetAt)!,
        encounters: [],
      }).map((x) => [x.key, x.value]),
    );
    expect(r.type).toBe('Raumsonde');
    expect(r.start).toBe('05.09.1977');
    expect(r.sun).toMatch(/^16\d AU$/);
    expect(r.earth).toBe('166 AU');
    expect(r.light).toMatch(/^2[23],\d h$/);
    expect(r.speed).toMatch(/^16,9 km\/s$/);
  });
  it('jede Sonde: letzte Zeile „3D-Modell: NASA (nicht maßstäblich)“ (M12.4)', () => {
    const index = JSON.parse(readFileSync(new URL('../../public/data/spacecraft/index.json', import.meta.url), 'utf8')) as { spacecraft: { id: string }[] };
    expect(index.spacecraft).toHaveLength(7);
    for (const { id } of index.spacecraft) {
      const last = craftRows({ id, name: id, startJd: 2443392.5, sunAu: 1, earthAu: 1, lightHours: 1, speedKmS: 1, encounters: [] }).at(-1);
      expect(last).toEqual({ key: 'model', label: '3D-Modell', value: 'NASA (nicht maßstäblich)' });
    }
  });
  it('Begegnungszeile: „Jupiter · 05.03.1979 · 349 000 km“', () => {
    expect(encounterLabel('Jupiter', Date.parse('1979-03-05T12:00:00Z') / 86_400_000 + 2440587.5, 348_650)).toBe(`Jupiter · 05.03.1979 · 349${NB}000 km`);
    expect(formatDate(2451545)).toBe('01.01.2000');
  });
});

describe('Info-Zeilen in der Sandbox (M8.7)', () => {
  it('Planet: Typ, Radius, Masse ×k, Entfernung Sonne, Geschwindigkeit – ohne Umlaufzeit und a/e/i', () => {
    const rows = sandboxRows(byId('jupiter'), { massFactor: 10, sunAu: 5.2, speedKmS: 13.07 });
    expect(rows.map((r) => r.key)).toEqual(['type', 'radius', 'mass', 'sun', 'speed']);
    const r = Object.fromEntries(rows.map((x) => [x.key, x.value]));
    expect(r.type).toBe('Planet');
    expect(r.mass).toBe('×10');
    expect(r.sun).toBe('5,20 AU');
    expect(r.speed).toBe('13,1 km/s');
    for (const k of ['period', 'a', 'e', 'i', 'day', 'earth']) expect(r[k]).toBeUndefined();
  });
  it('Masse ×0,1 mit Komma; Sonne nur Typ, Radius, Masse', () => {
    expect(sandboxRows(byId('earth'), { massFactor: 0.1, sunAu: 1, speedKmS: 29.8 }).find((x) => x.key === 'mass')!.value).toBe('×0,1');
    expect(sandboxRows(byId('sun'), { massFactor: 1, sunAu: 0, speedKmS: 0 }).map((x) => x.key)).toEqual(['type', 'radius', 'mass']);
  });
});

describe('exoRows (M9.3)', () => {
  const trappist = exoSystems.find((s) => s.id === 'trappist-1')!;
  const exoBodies = toBodyData(trappist);
  const exoPos = heliocentricPositions(exoBodies, JD_J2000);
  const exo = (id: string, sys: ExoSystem = trappist, list = exoBodies) =>
    Object.fromEntries(exoRows(list.find((b) => b.id === id)!, sys, heliocentricPositions(list, JD_J2000)).map((r) => [r.key, r.value]));

  it('TRAPPIST-1 b: Jahr, Einstrahlung, T_eq, Typ, Halbachse in % der Merkurbahn', () => {
    const r = exo('trappist-1b');
    expect(r.type).toBe('Gesteinsplanet');
    expect(r.period).toBe('1,51 Tage');
    expect(r.insolation).toBe('4,15 × Erde');
    expect(r.teq).toBe('398 K · Erde 278 K');
    expect(r.radius).toBe('1,12 R⊕');
    expect(r.mass).toBe('1,37 M⊕');
    expect(r.a).toBe('0,0115 AU · 2,98 % der Merkurbahn');
    expect(r.i).toBe('89,728°');
    expect(r.pos).toBeUndefined();
    expect(exoRows(exoBodies[1], trappist, exoPos).find((x) => x.key === 'sun')!.label).toBe('Entfernung Stern');
  });
  it('Stern: Typ, Radius, Masse, T_eff, Leuchtkraft, 12,47 pc → 40,7 Lj', () => {
    const r = exo('trappist-1');
    expect(r).toMatchObject({ type: 'Stern', radius: '0,119 R☉', mass: '0,0898 M☉', teff: `2${NB}566 K`, dist: '40,7 Lj' });
    expect(r.lum).toBe('0,000553 L☉');
    expect(formatLightYears(12.47)).toBe('40,7 Lj');
  });
  it('Default-Felder tragen „(geschätzt)“, fehlendes t0 „Bahnposition geschätzt“', () => {
    const sys: ExoSystem = {
      ...trappist,
      planets: [{ id: 'x-b', name: 'X b', periodDays: 3, massEarth: 8 }, { id: 'x-c', name: 'X c', periodDays: 9, radiusEarth: 2, massEarth: 5, inclinationDeg: 88 }],
    };
    const r = exo('x-b', sys, toBodyData(sys));
    expect(r.radius).toContain('(geschätzt)');
    expect(r.i).toContain('(geschätzt)');
    expect(r.e).toBe('0 (geschätzt)');
    expect(r.pos).toBe('Bahnposition geschätzt');
    expect(exo('x-c', sys, toBodyData(sys)).radius).not.toContain('geschätzt');
  });
  it('Jahr: unter 2 a in Tagen, darüber in Jahren', () => {
    expect(formatYear(88)).toBe('88,0 Tage');
    expect(formatYear(4332.6)).toBe('11,9 Jahre');
  });
});

describe('Info-Zeilen eines L2-Teleskops (M14.3)', () => {
  const read = (file: string): unknown => JSON.parse(readFileSync(new URL(`../../public/data/satellites/${file}`, import.meta.url), 'utf8'));
  const sats: TrackSatellite[] = (read('index.json') as { satellites: SatelliteEntry[] }).satellites
    .filter((e) => e.source === 'track')
    .map((e) => ({ ...e, track: read(`${e.id}.json`) as SpacecraftTrack }));
  const info = (id: string, jd: number) => satelliteInfo(sats.find((s) => s.id === id)!, jd, [1, 0, 0]);
  const value = (rows: { key: string; value: string }[], key: string) => rows.find((r) => r.key === key)?.value;

  it('JWST: 1,1–1,8 Mio. km, 3,9–5,9 s', () => {
    for (let jd = 2459700; jd < 2463200; jd += 97) {
      const i = info('jwst', jd)!;
      expect(i.earthKm).toBeGreaterThan(1.1e6);
      expect(i.earthKm).toBeLessThan(1.8e6);
      const s = Number(value(satelliteRows(i), 'light')!.replace(' s', '').replace(',', '.'));
      expect(s).toBeGreaterThan(3.9);
      expect(s).toBeLessThan(5.9);
    }
  });
  it('Typ, Start, Ort, km statt AU; Betrieb nur bei Gaia', () => {
    const rows = satelliteRows(info('jwst', 2461400)!);
    expect(rows.map((r) => r.key)).toEqual(['type', 'start', 'place', 'earth', 'light', 'sun', 'model']);
    expect(value(rows, 'start')).toBe('25.12.2021');
    expect(value(rows, 'earth')).toMatch(/ km$/);
    expect(value(satelliteRows(info('gaia', 2460000)!), 'operation')).toBe('bis 27.03.2025');
    expect(value(satelliteRows(info('euclid', 2461000)!), 'start')).toBe('01.07.2023');
  });
  it('„3D-Modell“ nur bei Satelliten mit Modell (M14.7)', () => {
    expect(value(satelliteRows(info('jwst', 2461400)!), 'model')).toBe('NASA (nicht maßstäblich)');
    expect(value(satelliteRows(info('euclid', 2461000)!), 'model')).toBeUndefined();
  });
  it('außerhalb der Abdeckung: null; Gaia heute springt auf 2025-03-26', () => {
    const gaia = sats.find((s) => s.id === 'gaia')!;
    expect(info('gaia', 2461400)).toBeNull();
    const jd = clampToCoverage(trackCoverage(gaia.track), 2461400);
    expect(formatDate(jd)).toBe('26.03.2025');
    expect(info('gaia', jd)).not.toBeNull();
  });
});

describe('Info-Zeilen eines Erdorbiters (M14.5)', () => {
  const file = new URL('../../public/data/satellites/index.json', import.meta.url);
  const sats = (JSON.parse(readFileSync(file, 'utf8')) as { satellites: SatelliteEntry[] }).satellites;
  const rows = (id: string) =>
    Object.fromEntries(satelliteRows(satelliteInfo(sats.find((s) => s.id === id) as ElementSatellite, 2461400, [1, 0, 0])!).map((r) => [r.key, r.value]));

  it('ISS: Höhe, Umlaufzeit, Geschwindigkeit, Hinweis', () => {
    const r = rows('iss');
    expect(r.type).toBe('Raumstation');
    expect(r.start).toBe('20.11.1998');
    expect(r.height).toBe('426 km');
    expect(r.period).toBe('1,549 h');
    expect(r.speed).toBe('7,66 km/s');
    expect(r.orbit).toContain('Ort nur ungefähr');
    expect(r.model).toBe('NASA (nicht maßstäblich)');
    expect(r.earth).toBeUndefined();
  });

  it('jeder Erdorbiter hat einen Starttag (sonst gälte die Spur-Regel)', () => {
    for (const s of sats.filter((e) => e.source === 'elements')) expect(LAUNCH_DATES[s.id]).toBeDefined();
  });

  it('Chandra und TESS: Höhe als Spanne Perigäum–Apogäum, mit 3D-Modell (M14.8)', () => {
    for (const [id, start] of [['chandra', '23.07.1999'], ['tess', '18.04.2018']]) {
      const r = rows(id);
      expect(r.type).toBe('Weltraumteleskop');
      expect(r.start).toBe(start);
      const [low, high] = r.height!.replace(' km', '').split('–').map((v) => Number(v.replace(/\D/g, '')));
      expect(high).toBeGreaterThan(2 * low);
      expect(r.model).toBe('NASA (nicht maßstäblich)');
    }
  });

  it('Hubble: Teleskop, Start am 24.04.1990', () => {
    expect(rows('hubble').type).toBe('Weltraumteleskop');
    expect(rows('hubble').start).toBe('24.04.1990');
  });
});

describe('Erklärungen ⓘ (M15.3)', () => {
  it('Halbachse, Exzentrizität, Inklination und Sterntag haben eine Erklärung; Geläufiges nicht', () => {
    const labels = infoRows(byId('mars'), positions, bodies).map((r) => r.label);
    for (const l of ['Halbachse a', 'Exzentrizität e', 'Inklination i', 'Sterntag']) {
      expect(labels).toContain(l);
      expect(HINTS[l]).toBeTruthy();
    }
    for (const l of ['Typ', 'Radius']) expect(HINTS[l]).toBeUndefined();
  });
  it('jede Erklärung gehört zu einer Zeile, die das Panel wirklich zeigt', () => {
    const used = new Set<string>();
    const collect = (rows: { label: string }[]) => rows.forEach((r) => used.add(r.label));
    const all = [...bodies, ...comets.map(cometToBody)];
    for (const b of all) collect(infoRows(b, heliocentricPositions(all, JD_J2000), all, undefined, JD_J2000));
    for (const system of exoSystems) for (const b of toBodyData(system)) collect(exoRows(b, system, new Map()));
    collect(craftRows({ id: 'x', name: 'x', startJd: JD_J2000, sunAu: 1, earthAu: 1, lightHours: 1, speedKmS: 1, encounters: [] }));
    for (const label of Object.keys(HINTS)) expect(used, label).toContain(label);
  });
});
