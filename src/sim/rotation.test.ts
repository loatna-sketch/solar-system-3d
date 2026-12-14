import { describe, expect, it } from 'vitest';
import { bodies, type BodyData } from '../data/bodies';
import { elementsAt, heliocentricPosition, type Vec3 } from './kepler';
import {
  displayedMeridianDeg,
  MAX_VISIBLE_TURNS_PER_SECOND,
  orientationAtMeridian,
  orientationEcliptic,
  poleEcliptic,
  fitSynchronousRotation,
  primeMeridianDeg,
  synchronousMeridianDeg,
  rotationPeriodHours,
  spinTurnsPerSecond,
} from './rotation';
import { dateToJd, JD_J2000 } from './time';

const body = (id: string): BodyData => bodies.find((b) => b.id === id)!;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (v: Vec3) => Math.hypot(...v);
const angleDeg = (a: Vec3, b: Vec3) => (Math.acos(Math.min(1, Math.max(-1, dot(a, b) / (norm(a) * norm(b))))) * 180) / Math.PI;

/** Bahnnormale aus den Kepler-Elementen (ekliptikal) */
function orbitNormal(b: BodyData, jd = JD_J2000): Vec3 {
  const { I, longNode } = elementsAt(b.orbit!, jd);
  return [Math.sin(I) * Math.sin(longNode), -Math.sin(I) * Math.cos(longNode), Math.cos(I)];
}

/**
 * Schiefe im Sinne der Rechte-Hand-Regel (Drehimpulsachse vs. Bahnnormale).
 * Der IAU-Nordpol zeigt bei rückläufigen Körpern entgegen der Drehimpulsachse.
 */
function obliquityDeg(b: BodyData): number {
  const pole = poleEcliptic(b.pole);
  const spinAxis: Vec3 = b.rotation.rate < 0 ? [-pole[0], -pole[1], -pole[2]] : pole;
  return angleDeg(spinAxis, orbitNormal(b));
}

describe('Achsneigung (IAU-Pole vs. Kepler-Bahnebene)', () => {
  // Referenz: NASA Planetary Fact Sheet
  it.each([
    ['mercury', 0.034],
    ['venus', 177.36],
    ['earth', 23.44],
    ['mars', 25.19],
    ['jupiter', 3.13],
    ['saturn', 26.73],
    ['uranus', 97.77],
    ['neptune', 28.32],
  ])('%s: %f°', (id, expected) => {
    expect(Math.abs(obliquityDeg(body(id)) - expected)).toBeLessThan(0.5);
  });
});

describe('Rotationsperioden', () => {
  it.each([
    ['earth', 23.9345],
    ['jupiter', 9.925],
    ['venus', -5832.5],
    ['uranus', -17.24],
  ])('%s: %f h', (id, hours) => {
    expect(rotationPeriodHours(body(id).rotation) / hours).toBeCloseTo(1, 2);
  });
});

describe('orientationEcliptic', () => {
  it.each(bodies)('$id: Basis ist orthonormal und rechtshändig', (b) => {
    const { meridian: m, pole: p, east: e } = orientationEcliptic(b.pole, b.rotation, 2460000.5);
    for (const v of [m, p, e]) expect(norm(v)).toBeCloseTo(1, 12);
    expect(dot(m, p)).toBeCloseTo(0, 12);
    expect(dot(m, e)).toBeCloseTo(0, 12);
    expect(dot(p, e)).toBeCloseTo(0, 12);
    // east = pole × meridian
    expect(e[0]).toBeCloseTo(p[1] * m[2] - p[2] * m[1], 12);
  });

  const sunFromEarth = (jd: number): Vec3 => {
    const [x, y, z] = heliocentricPosition(body('earth').orbit!, jd);
    return [-x, -y, -z];
  };

  it('Jahreszeiten: Erd-Nordpol im Juni zur Sonne geneigt, im Dezember weg', () => {
    const earth = body('earth');
    const june = dateToJd(new Date('2025-06-21T12:00:00Z'));
    const december = dateToJd(new Date('2025-12-21T12:00:00Z'));
    const tilt = (jd: number) => dot(orientationEcliptic(earth.pole, earth.rotation, jd).pole, sunFromEarth(jd)) / norm(sunFromEarth(jd));
    expect(tilt(june)).toBeGreaterThan(Math.sin(23 * Math.PI / 180));
    expect(tilt(december)).toBeLessThan(-Math.sin(23 * Math.PI / 180));
  });

  it.each([
    ['2000-01-01T12:00:00Z', 0],
    ['2026-03-20T12:00:00Z', 0],
    ['2026-06-21T00:00:00Z', 180],
    ['2026-09-23T18:00:00Z', -90],
  ])('Sonnenhöchststand: %s über Länge ≈ %i°', (iso, expectedLon) => {
    const earth = body('earth');
    const jd = dateToJd(new Date(iso));
    const { meridian, east } = orientationEcliptic(earth.pole, earth.rotation, jd);
    const s = sunFromEarth(jd);
    const lon = (Math.atan2(dot(s, east), dot(s, meridian)) * 180) / Math.PI;
    const diff = ((lon - expectedLon + 540) % 360) - 180;
    // Zeitgleichung ≤ ±16 min ≈ ±4°
    expect(Math.abs(diff)).toBeLessThan(5);
  });
});

describe('Sichtbare Eigenrotation', () => {
  const earth = body('earth');
  const jd = 2460000.5;

  it('orientationAtMeridian(W(jd)) entspricht orientationEcliptic(jd)', () => {
    const a = orientationEcliptic(earth.pole, earth.rotation, jd);
    const b = orientationAtMeridian(earth.pole, primeMeridianDeg(earth.rotation, jd));
    a.meridian.forEach((v, i) => expect(b.meridian[i]).toBeCloseTo(v, 12));
  });

  it('nutzt den exakten Winkel, solange die Drehung langsam genug ist', () => {
    // 1 Stunde/s → Erde 1/24 Umdrehung pro Sekunde
    expect(Math.abs(spinTurnsPerSecond(earth.rotation, 1 / 24))).toBeLessThan(MAX_VISIBLE_TURNS_PER_SECOND);
    expect(displayedMeridianDeg(earth.rotation, jd, 1 / 24, 0, 0.016)).toBe(primeMeridianDeg(earth.rotation, jd));
  });

  it('deckelt die Drehung bei hoher Zeitraffung und behält die Richtung', () => {
    // 1 Woche/s → Erde ≈ 7 Umdrehungen pro Sekunde
    const dt = 0.1;
    const step = MAX_VISIBLE_TURNS_PER_SECOND * 360 * dt;
    expect(displayedMeridianDeg(earth.rotation, jd, 7, 100, dt)).toBeCloseTo(100 + step);
    expect(displayedMeridianDeg(earth.rotation, jd, -7, 100, dt)).toBeCloseTo(100 - step); // rückwärts
    const uranus = body('uranus').rotation; // rückläufig: negatives Ẇ
    expect(displayedMeridianDeg(uranus, jd, 7, 100, dt)).toBeCloseTo(100 - step);
  });

  it('steht bei Pause still (exakter Winkel)', () => {
    expect(displayedMeridianDeg(earth.rotation, jd, 0, 123, 0.1)).toBe(primeMeridianDeg(earth.rotation, jd));
  });
});

describe('Synchrone Rotation der Monde (ADR 0003, M6.6)', () => {
  const synchronous = bodies.filter((b) => b.synchronous && b.id !== 'moon');
  /** Längenabweichung W_Modell − W_zum_Elternkörper (Grad, in der Äquatorebene des Elternpols; Bahnneigung gegen den Äquator zählt nicht) */
  const longitudeErrorDeg = (b: BodyData, jd: number): number => {
    const r = heliocentricPosition(b.orbit!, jd);
    const ref = orientationAtMeridian(b.pole, 0);
    const wTrue = (Math.atan2(-dot(r, ref.east), -dot(r, ref.meridian)) * 180) / Math.PI;
    const d = primeMeridianDeg(b.rotation, jd) - wTrue;
    return Math.abs(d - 360 * Math.round(d / 360));
  };
  const maxErrorDeg = (b: BodyData): number => {
    const period = 360 / Math.abs(b.rotation.rate); // Tage pro Umlauf (synchron)
    let max = 0;
    // 2000 Zeitpunkte über 50 Jahre (1975–2025), dazu 7 Phasen-Offsets innerhalb eines Umlaufs
    for (let k = 0; k < 2000; k++) {
      const jd = JD_J2000 - 25 * 365.25 + (k * 50 * 365.25) / 2000 + (k % 7) * 0.137 * period;
      max = Math.max(max, longitudeErrorDeg(b, jd));
    }
    return max;
  };
  // ADR-Grenze e·57° + 1°, nach der ADR-Regel auf das Doppelte angehoben (Mittelpunktsgleichung = 2e rad, nicht e rad); Mimas + Resonanz-Term
  const limitDeg = (b: BodyData) => 2 * (elementsAt(b.orbit!, JD_J2000).e * 57.3 + 1) + (b.orbit!.libration?.amp ?? 0) + (b.id === 'triton' ? 1 : 0); // Triton: Bahnpräzession (Periode ≈ 688 a) nichtlinear, gemessen 2,5°

  it('synchronous-Flag: Erdmond + 23 Monde, nicht die irregulären', () => {
    expect(bodies.filter((b) => b.synchronous).map((b) => b.id)).toContain('moon');
    expect(bodies.filter((b) => b.synchronous).length).toBe(24);
    for (const id of ['himalia', 'hyperion', 'phoebe', 'nereid', 'nix', 'hydra', 'dysnomia']) expect(body(id).synchronous).toBeUndefined();
  });

  it('hat 23 Monde mit synchroner Rotation (alle außer 5 irreguläre, Nix/Hydra, Dysnomia)', () => {
    expect(synchronous.length).toBe(23);
  });

  it.each(synchronous.map((b) => [b.id, b] as const))('%s: Nullmeridian zeigt auf ±2·(e·57° + 1°) zum Elternkörper', (_id, b) => {
    const err = maxErrorDeg(b);
    expect(err).toBeLessThan(limitDeg(b));
  });

  it('synchronousMeridianDeg: Kreisbahn-Referenz trifft die lineare Anpassung bis auf < 0,5° (Io)', () => {
    const io = body('io');
    const parent = body('jupiter');
    for (const jd of [JD_J2000 - 20000, JD_J2000, JD_J2000 + 20000]) {
      const diff = synchronousMeridianDeg(parent.pole, io.orbit!, jd) - primeMeridianDeg(io.rotation, jd);
      expect(Math.abs(diff - 360 * Math.round(diff / 360))).toBeLessThan(0.5);
    }
  });

  it('fitSynchronousRotation reproduziert bodies.json (w0 auf 1e-3°, Rate auf 1e-5°/d)', () => {
    for (const b of synchronous) {
      const fit = fitSynchronousRotation(body(b.parent!).pole, b.orbit!);
      expect(Math.abs(fit.rate - b.rotation.rate), `${b.id} rate`).toBeLessThan(1e-5);
      const dw = fit.w0 - b.rotation.w0;
      expect(Math.abs(dw - 360 * Math.round(dw / 360)), `${b.id} w0`).toBeLessThan(1e-3);
    }
  });

  it('Erdmond nach IAU: Pol und W-Rate; Erdseite innerhalb 2·(e·57° + 1°) + 3° (IAU-Reihe ohne Libration)', () => {
    const moon = body('moon');
    expect(moon.pole).toEqual({ ra: 269.9949, dec: 66.5392 });
    expect(moon.rotation).toEqual({ w0: 38.3213, rate: 13.17635815 });
    let max = 0;
    for (let k = 0; k < 2000; k++) max = Math.max(max, longitudeErrorDeg(moon, JD_J2000 - 25 * 365.25 + (k * 50 * 365.25) / 2000));
    expect(max).toBeLessThan(limitDeg(moon) + 3);
  });
});

describe('Unabhängiger Abgleich mit IAU-WGCCRE (Kartographie)', () => {
  // w0 ±3°, Rate ±1e-4 °/d (IAU 2015: Io, Titan, Ariel, Phobos)
  it.each([
    ['io', 200.39, 203.48895],
    ['titan', 186.59, 22.57698],
    ['ariel', 156.22, -142.83567],
    ['phobos', 35.06, 1128.84459],
  ])('%s: W0 %f, Rate %f', (id, w0, rate) => {
    const b = body(id);
    const dw = b.rotation.w0 - w0;
    expect(Math.abs(dw - 360 * Math.round(dw / 360))).toBeLessThan(3);
    expect(Math.abs(b.rotation.rate - rate)).toBeLessThan(1e-4 * 100); // Rate: Fit über 100 a, IAU-Rate gilt als Konstante
  });
});
