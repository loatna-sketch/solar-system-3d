import { describe, expect, it } from 'vitest';
import { bodies as allBodies, cometToBody, comets } from './data/bodies';
import { exoSystems } from './data/exoplanets';
import { toBodyData } from './sim/exoplanet';

// Monde haben ein eigenes Gesetz (ADR 0003, M6.3); hier nur Körper um die Sonne
const bodies = allBodies.filter((b) => !b.parent);
import {
  AU_KM,
  blendScale,
  COMPRESSED,
  EARTH_RADIUS_KM,
  LUNAR_APOGEE_KM,
  sceneEarthDistance,
  sceneEarthOffset,
  overviewRadius,
  REAL,
  sceneDistance,
  systemLambdaOf,
  systemScales,
  sceneExtent,
  sceneMoonDistance,
  sceneMoonOffset,
  sceneMoonRadius,
  sceneRadius,
  sceneRingRadius,
  toScene,
  toSceneDirection,
  type ScaleConfig,
} from './scale';
import type { Vec3 } from './sim/kepler';

type Body = (typeof bodies)[number];
const semiMajorAxis = (b: Body) => b.orbit?.a[0] ?? 0;
const perihelion = (b: Body) => semiMajorAxis(b) * (1 - (b.orbit?.e[0] ?? 0));
const aphelion = (b: Body) => semiMajorAxis(b) * (1 + (b.orbit?.e[0] ?? 0));

describe('Skalierung', () => {
  it('ist streng monoton', () => {
    expect(sceneRadius(2000)).toBeLessThan(sceneRadius(3000));
    expect(sceneDistance(1)).toBeLessThan(sceneDistance(2));
  });

  it('bildet 1 AU auf distanceFactor ab', () => {
    expect(sceneDistance(1)).toBeCloseTo(COMPRESSED.distanceFactor);
  });

  it('erhält die Größenreihenfolge der Körper', () => {
    const byKm = [...bodies].sort((a, b) => a.radiusKm - b.radiusKm).map((b) => b.id);
    const byScene = [...bodies].sort((a, b) => sceneRadius(a.radiusKm) - sceneRadius(b.radiusKm)).map((b) => b.id);
    expect(byScene).toEqual(byKm);
  });

  it.each([0, 0.1, 0.25, 0.5, 0.75, 0.9, 1])(
    'lässt bei Überblendung t = %s keine Körper überlappen (Aphel innen vs. Perihel außen, inkl. Sonne und Ringe; Zwergplaneten außer Ceres kreuzen Nachbarbahnen)',
    (t) => {
      const cfg = blendScale(COMPRESSED, REAL, t);
      const sorted = bodies.filter((b) => b.type !== 'dwarf' || b.id === 'ceres').sort((a, b) => semiMajorAxis(a) - semiMajorAxis(b));
      for (let i = 1; i < sorted.length; i++) {
        const inner = sorted[i - 1];
        const outer = sorted[i];
        const innerEdge = sceneDistance(aphelion(inner), cfg) + sceneExtent(inner, cfg);
        const outerEdge = sceneDistance(perihelion(outer), cfg) - sceneExtent(outer, cfg);
        expect(outerEdge, `${inner.id} ↔ ${outer.id}`).toBeGreaterThan(innerEdge);
      }
    },
  );
});

describe('realer Maßstab', () => {
  it('verwendet für Radien und Abstände dieselbe Einheit', () => {
    expect(sceneRadius(AU_KM, REAL)).toBeCloseTo(sceneDistance(1, REAL), 12);
  });

  it('ist linear', () => {
    expect(sceneRadius(6371 * 2, REAL)).toBeCloseTo(2 * sceneRadius(6371, REAL), 15);
    expect(sceneDistance(30, REAL)).toBeCloseTo(30 * sceneDistance(1, REAL), 12);
  });

  it('bildet 1 AU wie der komprimierte Maßstab ab', () => {
    expect(sceneDistance(1, REAL)).toBe(sceneDistance(1, COMPRESSED));
  });
});

describe('blendScale', () => {
  it('liefert an den Endpunkten exakt die beiden Maßstäbe', () => {
    expect(blendScale(COMPRESSED, REAL, 0)).toEqual(COMPRESSED);
    expect(blendScale(COMPRESSED, REAL, 1)).toEqual(REAL);
  });

  it('verändert Radien und Abstände monoton in t (log-linear)', () => {
    const ts = Array.from({ length: 11 }, (_, i) => i / 10);
    const cfgs: ScaleConfig[] = ts.map((t) => blendScale(COMPRESSED, REAL, t));
    for (const radiusKm of [2439.7, 6371, 69911, 695700]) {
      const r = cfgs.map((c) => sceneRadius(radiusKm, c));
      for (let i = 1; i < r.length; i++) expect(r[i]).toBeLessThan(r[i - 1]);
    }
    // Abstände: unter 1 AU schrumpfen sie (√r > r), darüber wachsen sie
    for (const au of [0.39, 5.2, 30.07]) {
      const d = cfgs.map((c) => sceneDistance(au, c));
      for (let i = 1; i < d.length; i++) expect(Math.sign(d[i] - d[i - 1])).toBe(Math.sign(au - 1));
    }
  });

  it('interpoliert im Log-Raum (Mitte = geometrisches Mittel)', () => {
    const mid = sceneRadius(6371, blendScale(COMPRESSED, REAL, 0.5));
    expect(mid).toBeCloseTo(Math.sqrt(sceneRadius(6371, COMPRESSED) * sceneRadius(6371, REAL)), 12);
  });
});

describe('toScene', () => {
  it('tauscht Achsen: ekliptisch Nord (z) → Szene oben (y), y → −z', () => {
    const [x, y, z] = toScene([0, 0, 1]);
    expect([x, y, z].map((v) => v + 0)).toEqual([0, sceneDistance(1), 0]);
    expect(toScene([0, 1, 0])[2]).toBeCloseTo(-sceneDistance(1));
  });

  it('erhält die Richtung und komprimiert nur den Abstand', () => {
    const p: [number, number, number] = [3, -4, 1.2];
    const r = Math.hypot(...p);
    const s = toScene(p);
    expect(Math.hypot(...s)).toBeCloseTo(sceneDistance(r));
    const k = Math.hypot(...s) / r;
    expect(s[0]).toBeCloseTo(p[0] * k);
    expect(s[1]).toBeCloseTo(p[2] * k);
    expect(s[2]).toBeCloseTo(-p[1] * k);
  });

  it('bildet den Ursprung auf den Ursprung ab', () => {
    expect(toScene([0, 0, 0])).toEqual([0, 0, 0]);
  });
});

describe('toSceneDirection', () => {
  it('ist eine echte Drehung (Determinante +1) ohne Kompression', () => {
    const ex = toSceneDirection([1, 0, 0]);
    const ey = toSceneDirection([0, 1, 0]);
    const ez = toSceneDirection([0, 0, 1]);
    const det =
      ex[0] * (ey[1] * ez[2] - ey[2] * ez[1]) - ex[1] * (ey[0] * ez[2] - ey[2] * ez[0]) + ex[2] * (ey[0] * ez[1] - ey[1] * ez[0]);
    expect(det).toBe(1);
    expect(Math.hypot(...toSceneDirection([3, 4, 12]))).toBe(13);
  });

  it('stimmt in der Richtung mit toScene überein', () => {
    const p: [number, number, number] = [0.3, -1.2, 0.05];
    const a = toSceneDirection(p);
    const b = toScene(p);
    const k = Math.hypot(...b) / Math.hypot(...a);
    a.forEach((v, i) => expect(v * k).toBeCloseTo(b[i]));
  });
});

describe('sceneRingRadius', () => {
  it('folgt dem Mondgesetz: R_p,Szene · (Ring/R_p)^p', () => {
    expect(sceneRingRadius(120_000, 60_000)).toBeCloseTo(Math.SQRT2 * sceneRadius(60_000), 12);
  });

  it('real unverändert: im selben Verhältnis wie der Körperradius', () => {
    expect(sceneRingRadius(120_000, 60_000, REAL)).toBeCloseTo(2 * sceneRadius(60_000, REAL), 15);
  });

  it('Saturnringe komprimiert 1,13–1,55 R (ADR 0003)', () => {
    const saturn = bodies.find((b) => b.id === 'saturn')!;
    const R = sceneRadius(saturn.radiusKm);
    expect(sceneRingRadius(saturn.rings!.innerKm, saturn.radiusKm) / R).toBeCloseTo(1.13, 2);
    expect(sceneRingRadius(saturn.rings!.outerKm, saturn.radiusKm) / R).toBeCloseTo(1.55, 2);
  });
});

describe('Mondmaßstab', () => {
  const moon = allBodies.find((b) => b.id === 'moon')!;
  const earth = allBodies.find((b) => b.id === 'earth')!;
  const moons = allBodies.filter((b) => b.parent);

  it('REAL ist exakt linear: Abstand = radiusFactor·d (km), Radius = sceneRadius', () => {
    for (const m of moons) {
      const parent = allBodies.find((b) => b.id === m.parent)!;
      const a = m.orbit!.a[0];
      expect(sceneMoonDistance(a, parent.radiusKm, REAL) / (REAL.radiusFactor * a * AU_KM), m.id).toBeCloseTo(1, 12);
      expect(sceneMoonRadius(m.radiusKm, parent.radiusKm, REAL) / sceneRadius(m.radiusKm, REAL), m.id).toBeCloseTo(1, 12);
    }
  });

  it('REAL: Erdmond-Abstand entspricht dem Abstand in Szenen-Einheiten des Erdmaßstabs', () => {
    // radiusFactor = distanceFactor/AU_KM → 1 AU real = distanceFactor Einheiten
    expect(sceneMoonDistance(1, earth.radiusKm, REAL)).toBeCloseTo(sceneDistance(1, REAL), 10);
  });

  it('COMPRESSED: Erdmond ≈ 2,58 Einheiten von der Erde, Radius √-gestaucht', () => {
    expect(sceneMoonDistance(moon.orbit!.a[0], earth.radiusKm)).toBeCloseTo(2.58, 1);
    expect(sceneMoonRadius(moon.radiusKm, earth.radiusKm)).toBeCloseTo(sceneRadius(earth.radiusKm) * Math.sqrt(moon.radiusKm / earth.radiusKm), 12);
  });

  it('blendScale: Endpunkte exakt inkl. Mondexponenten, Mitte linear', () => {
    expect(blendScale(COMPRESSED, REAL, 0)).toMatchObject({ moonDistanceExponent: 0.5, moonRadiusExponent: 0.5, farDistanceExponent: 0.15 });
    expect(blendScale(COMPRESSED, REAL, 1)).toMatchObject({ moonDistanceExponent: 1, moonRadiusExponent: 1, farDistanceExponent: 1 });
    expect(blendScale(COMPRESSED, REAL, 0.5)).toMatchObject({ moonDistanceExponent: 0.75, moonRadiusExponent: 0.75 });
  });

  it('sceneMoonOffset erhält die Richtung (Achsentausch wie toSceneDirection) und stellt den Abstand ein', () => {
    const rel: [number, number, number] = [0.001, -0.002, 0.0005];
    const off = sceneMoonOffset(rel, earth.radiusKm);
    const dir = toSceneDirection(rel);
    const k = Math.hypot(...off) / Math.hypot(...dir);
    dir.forEach((v, i) => expect(v * k).toBeCloseTo(off[i], 12));
    expect(Math.hypot(...off)).toBeCloseTo(sceneMoonDistance(Math.hypot(...rel), earth.radiusKm), 12);
    expect(sceneMoonOffset([0, 0, 0], earth.radiusKm)).toEqual([0, 0, 0]);
  });
});

describe('overviewRadius', () => {
  it.each([COMPRESSED, REAL])('wird vom äußersten Planeten (Neptun-Aphel) bestimmt, nicht von Zwergplaneten', (cfg) => {
    const neptune = bodies.find((b) => b.id === 'neptune')!;
    const aphelion = neptune.orbit!.a[0] * (1 + neptune.orbit!.e[0]);
    const expected = sceneDistance(aphelion, cfg) + sceneRadius(neptune.radiusKm, cfg);
    expect(overviewRadius(bodies, cfg)).toBeCloseTo(expected, 9);
    expect(overviewRadius(bodies.filter((b) => b.type !== 'dwarf'), cfg)).toBe(overviewRadius(bodies, cfg));
    // Kometen (M10.4) ändern den Übersichtsradius nicht
    expect(overviewRadius([...bodies, ...comets.map(cometToBody)], cfg)).toBe(overviewRadius(bodies, cfg));
  });
});

describe('systemScales (ADR 0006)', () => {
  it('λ = 1 ist exakt COMPRESSED/REAL', () => {
    const s = systemScales(1);
    expect(s.compressed).toEqual(COMPRESSED);
    expect(s.real).toEqual(REAL);
  });

  it('TRAPPIST-1: λ = 0,002058, Stern komprimiert 0,93, Übersicht gegen Sonnensystem ± 1,5 % (komprimiert, real; Neptuns Aphel e = 0,009 ist beim Exosystem e = 0 nicht dabei)', () => {
    const exo = toBodyData(exoSystems.find((s) => s.id === 'trappist-1')!);
    const lambda = systemLambdaOf(exo);
    expect(lambda).toBeCloseTo(0.002058, 6);
    const { compressed, real } = systemScales(lambda);
    expect(sceneRadius(exo[0].radiusKm, compressed)).toBeCloseTo(0.93, 2);
    for (const [exoCfg, solarCfg] of [[compressed, COMPRESSED], [real, REAL]] as const) {
      const ratio = overviewRadius(exo, exoCfg) / overviewRadius(bodies, solarCfg);
      expect(Math.abs(ratio - 1)).toBeLessThan(0.015);
    }
    // b liegt außerhalb des Sterns: Abstand > 10 R★,Szene
    for (const cfg of [compressed, real]) {
      expect(sceneDistance(exo[1].orbit!.a[0], cfg)).toBeGreaterThan(10 * sceneRadius(exo[0].radiusKm, cfg));
    }
  });
});

describe('Erdnah-Gesetz (ADR 0011)', () => {
  const au = (km: number) => km / AU_KM;
  const rel = (a: number, b: number) => Math.abs(a / b - 1);
  const cfgs = [0, 0.25, 0.5, 0.75, 1].map((t) => blendScale(COMPRESSED, REAL, t));

  it('rechnet mit dem Erdradius aus den Körperdaten', () => {
    expect(EARTH_RADIUS_KM).toBe(allBodies.find((b) => b.id === 'earth')!.radiusKm);
  });

  it('ist bis zum Mond-Apogäum das Mondgesetz und dort stetig', () => {
    for (const cfg of cfgs) {
      for (const km of [6793, 26_560, 42_164, 384_400, LUNAR_APOGEE_KM]) {
        expect(sceneEarthDistance(au(km), cfg)).toBe(sceneMoonDistance(au(km), EARTH_RADIUS_KM, cfg));
      }
      expect(rel(sceneEarthDistance(au(LUNAR_APOGEE_KM * (1 + 1e-14)), cfg), sceneEarthDistance(au(LUNAR_APOGEE_KM), cfg))).toBeLessThan(1e-12);
    }
  });

  it('ist streng monoton, auch im Übergang', () => {
    for (const cfg of cfgs) {
      let last = 0;
      for (let km = 6500; km < 3e6; km *= 1.05) {
        const d = sceneEarthDistance(au(km), cfg);
        expect(d).toBeGreaterThan(last);
        last = d;
      }
    }
  });

  it('staucht komprimiert L2 auf 9,3–10,0 Erdradien; der Mond bleibt davor', () => {
    const r = sceneRadius(EARTH_RADIUS_KM);
    for (const km of [1.2e6, 1.5e6, 1.75e6]) {
      expect(sceneEarthDistance(au(km)) / r).toBeGreaterThanOrEqual(9.3);
      expect(sceneEarthDistance(au(km)) / r).toBeLessThanOrEqual(10);
    }
    expect(sceneEarthDistance(au(LUNAR_APOGEE_KM))).toBeLessThan(sceneEarthDistance(au(1.2e6)));
  });

  it('ist real exakt linear', () => {
    for (const km of [6793, 384_400, LUNAR_APOGEE_KM, 1.5e6, 3e6]) {
      expect(rel(sceneEarthDistance(au(km), REAL), sceneRadius(km, REAL))).toBeLessThan(1e-12);
    }
  });

  it('Versatz: Richtung exakt (Achsentausch), Länge nach dem Gesetz, Nullvektor bleibt null', () => {
    const v: Vec3 = [au(9e5), au(-1.2e6), au(3e5)];
    const o = sceneEarthOffset(v);
    const len = Math.hypot(...v);
    const k = sceneEarthDistance(len) / len;
    [v[0] * k, v[2] * k, -v[1] * k].forEach((x, i) => expect(o[i]).toBeCloseTo(x, 12));
    expect(sceneEarthOffset([0, 0, 0])).toEqual([0, 0, 0]);
    const out: Vec3 = [1, 1, 1];
    expect(sceneEarthOffset(v, REAL, out)).toBe(out);
  });
});
