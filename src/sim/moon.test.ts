import { describe, expect, it } from 'vitest';
import { precessEclipticToJ2000, moonGeocentric, moonSpherical } from './moon';
import { AU_KM, type Vec3 } from './kepler';
import { JD_J2000 } from './time';
import { moonposition } from 'astronomia';
import fixture from './__fixtures__/horizons-moon-theory.json';

const DEG = 180 / Math.PI;

describe('moonSpherical: Meeus Beispiel 47.a (1992-04-12 0h TD, Äquinoktium des Datums)', () => {
  const s = moonSpherical(2448724.5);
  it('Länge λ = 133,162655°', () => expect(Math.abs(s.lon * DEG - 133.162655)).toBeLessThan(1e-5));
  it('Breite β = −3,229126°', () => expect(Math.abs(s.lat * DEG + 3.229126)).toBeLessThan(1e-5));
  it('Entfernung Δ = 368 409,7 km', () => expect(Math.abs(s.distKm - 368409.7)).toBeLessThan(0.1));
});

describe('precessEclipticToJ2000', () => {
  it('ist bei J2000 die Identität', () => {
    for (const [lon, lat] of [[0.3, 0.05], [3.1, -0.08], [5.9, 0]]) {
      const r = precessEclipticToJ2000(lon, lat, JD_J2000);
      expect(Math.abs(r.lon - lon)).toBeLessThan(1e-12);
      expect(Math.abs(r.lat - lat)).toBeLessThan(1e-12);
    }
  });
  it('verschiebt die Länge um die allgemeine Präzession (≈ 1,397° pro Jahrhundert)', () => {
    // Allgemeine Präzession in Länge ≈ 5029″/Jh: 1 Jh nach J2000 ist die Länge im Datum um ≈ 1,397° größer als in J2000
    const r = precessEclipticToJ2000(1, 0, JD_J2000 + 36525);
    expect((1 - r.lon) * DEG).toBeGreaterThan(1.39);
    expect((1 - r.lon) * DEG).toBeLessThan(1.40);
  });
});

describe('moonGeocentric', () => {
  it('Betrag = Meeus-Entfernung in AU, Rückgabevektor wird wiederverwendet', () => {
    const out: Vec3 = [0, 0, 0];
    const v = moonGeocentric(2448724.5, out);
    expect(v).toBe(out);
    expect(Math.abs(Math.hypot(...v) * AU_KM - 368409.7)).toBeLessThan(0.1);
  });
});

describe('moonGeocentric gegen Horizons (Mond 301 relativ zu 399, 120 Zeitpunkte 1950–2050)', () => {
  const angleDeg = (a: Vec3, b: Vec3) => {
    const cos = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b));
    return Math.acos(Math.min(1, Math.max(-1, cos))) * DEG;
  };
  const errors = fixture.samples.map((s) => {
    const ref: Vec3 = [s.x, s.y, s.z];
    const pos = moonGeocentric(s.jd);
    return { deg: angleDeg(pos, ref), rel: Math.abs(Math.hypot(...pos) - Math.hypot(...ref)) / Math.hypot(...ref) };
  });
  it('hat 120 Samples', () => expect(errors).toHaveLength(120));
  it('Richtung < 0,005° (gemessen 0,0022°; ADR-Grenze 0,02°, Fit-Ellipse vorher 2,3°)', () => expect(Math.max(...errors.map((e) => e.deg))).toBeLessThan(0.005));
  it('Abstand < 0,01 % (gemessen 0,0017 %; ADR-Grenze 0,05 %, Fit-Ellipse vorher 2,2 %)', () => expect(Math.max(...errors.map((e) => e.rel))).toBeLessThan(0.0001));
});

describe('moonSpherical gegen das Referenzpaket astronomia (Tabellen-Abschrift, 1000 Zeitpunkte 1800–2200)', () => {
  it('λ, β < 1e-9°, Δ < 1e-6 km', () => {
    let dLon = 0, dLat = 0, dKm = 0;
    for (let k = 0; k < 1000; k++) {
      const jd = 2378496.5 + k * 146.37;
      const a = moonSpherical(jd);
      const r = moonposition.position(jd);
      dLon = Math.max(dLon, Math.abs(a.lon - r.lon) * DEG);
      dLat = Math.max(dLat, Math.abs(a.lat - r.lat) * DEG);
      dKm = Math.max(dKm, Math.abs(a.distKm - r.range));
    }
    expect(dLon).toBeLessThan(1e-9);
    expect(dLat).toBeLessThan(1e-9);
    expect(dKm).toBeLessThan(1e-6);
  });
});
