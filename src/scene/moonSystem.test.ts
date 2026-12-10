import { describe, expect, it } from 'vitest';
import { bodies } from '../data/bodies';
import { AU_KM, COMPRESSED, overviewRadius, REAL, sceneDistance, sceneExtent, sceneMoonDistance, sceneMoonOffset, sceneMoonRadius, type ScaleConfig } from '../scale';
import { fitDistance } from './cameraMath';
import { heliocentricPosition, type Vec3 } from '../sim/kepler';
import { JD_J2000 } from '../sim/time';
import { focusedSystemId, isMoonDetailVisible, moonDetailRadius, moonLineStale, moonOrbitSegments, moonRebuildDays } from './moonSystem';

const byId = new Map(bodies.map((b) => [b.id, b]));
const moons = bodies.filter((b) => b.parent);
const parentOf = (m: (typeof moons)[number]) => byId.get(m.parent!)!;
const systems = [...new Set(moons.map((m) => m.parent!))].map((id) => ({ parent: byId.get(id)!, moons: moons.filter((m) => m.parent === id) }));
const scales: [string, ScaleConfig][] = [
  ['komprimiert', COMPRESSED],
  ['real', REAL],
];

describe('Abstände komprimiert (ADR 0003)', () => {
  it.each(systems.map((s) => [s.parent.id, s] as const))('%s: Periapsis − r_Mond ≥ 1,1 × max(R_p, Ring)', (_, { parent, moons: ms }) => {
    const extent = sceneExtent(parent, COMPRESSED);
    for (const m of ms) {
      const peri = sceneMoonDistance(m.orbit!.a[0] * (1 - m.orbit!.e[0]), parent.radiusKm, COMPRESSED);
      const margin = peri - sceneMoonRadius(m.radiusKm, parent.radiusKm, COMPRESSED);
      expect(margin / extent, m.id).toBeGreaterThanOrEqual(1.1);
    }
  });

  it.each(systems.map((s) => [s.parent.id, s] as const))('%s: 2000 Zeitpunkte über 20 Jahre ohne Überlappung der Monde', (_, { parent, moons: ms }) => {
    for (let i = 0; i < 2000; i++) {
      const jd = JD_J2000 + 9131 + (i * 7305) / 2000; // 2025…2045
      const placed = ms.map((m) => ({
        id: m.id,
        r: sceneMoonRadius(m.radiusKm, parent.radiusKm, COMPRESSED),
        p: sceneMoonOffset(heliocentricPosition(m.orbit!, jd), parent.radiusKm, COMPRESSED),
      }));
      for (let a = 0; a < placed.length; a++) {
        for (let b = a + 1; b < placed.length; b++) {
          const d = Math.hypot(placed[a].p[0] - placed[b].p[0], placed[a].p[1] - placed[b].p[1], placed[a].p[2] - placed[b].p[2]);
          expect(d, `${placed[a].id}/${placed[b].id} @ ${jd}`).toBeGreaterThan(placed[a].r + placed[b].r);
        }
      }
    }
  });
});

describe('Detailstufe', () => {
  const detail = (id: string, cfg: ScaleConfig) => {
    const m = byId.get(id)!;
    return moonDetailRadius(m.orbit!, parentOf(m).radiusKm, cfg);
  };

  it.each(scales)('Mars-Fokus (Kamera 6 R) zeigt Phobos und Deimos (%s)', (_, cfg) => {
    const marsR = sceneMoonRadius(byId.get('mars')!.radiusKm, byId.get('mars')!.radiusKm, cfg); // = R_p,Szene
    for (const id of ['phobos', 'deimos']) expect(isMoonDetailVisible(6 * marsR, detail(id, cfg), true), id).toBe(true);
  });

  it.each(scales)('Übersicht verbirgt alle Monde (%s)', (_, cfg) => {
    // Kamera sitzt im Übersichtsabstand vom Ursprung; Abstand zum Elternkörper ≥ Übersichtsabstand − Abstand des Elternkörpers von der Sonne
    const fit = fitDistance(overviewRadius(bodies, cfg), 50, 16 / 9);
    // Zwergplaneten-Systeme (Eris: Aphel 98 AU) liegen außerhalb des Übersichtsradius, ihre Distanz ist nicht nach unten beschränkt
    for (const m of moons.filter((x) => parentOf(x).type === 'planet')) {
      const parent = parentOf(m);
      const aphelion = parent.orbit!.a[0] * (1 + parent.orbit!.e[0]);
      const cameraToParent = fit - sceneDistance(aphelion, cfg);
      expect(isMoonDetailVisible(cameraToParent, moonDetailRadius(m.orbit!, parent.radiusKm, cfg), true), m.id).toBe(false);
    }
  });

  it('Detailradius = max(3·d_Mond, 10·R_p) in Szenen-Einheiten', () => {
    const earth = byId.get('earth')!;
    const moon = byId.get('moon')!;
    expect(detail('moon', COMPRESSED)).toBeCloseTo(Math.max(3 * sceneMoonDistance(moon.orbit!.a[0], earth.radiusKm, COMPRESSED), 10 * sceneMoonRadius(earth.radiusKm, earth.radiusKm, COMPRESSED)), 12);
    // Phobos: 3·d < 10 R_p → Planetenradius gewinnt
    const mars = byId.get('mars')!;
    expect(detail('phobos', COMPRESSED)).toBeCloseTo(10 * sceneMoonRadius(mars.radiusKm, mars.radiusKm, COMPRESSED), 12);
  });

  it('Grenze ist exklusiv', () => {
    expect(isMoonDetailVisible(9.99, 10, true)).toBe(true);
    expect(isMoonDetailVisible(10, 10, true)).toBe(false);
    expect(isMoonDetailVisible(0, 10, false)).toBe(false);
  });
});

describe('Segmente (Sagitta < 0,1 r_Mond, 256…4096)', () => {
  const seg = (id: string) => moonOrbitSegments(byId.get(id)!.orbit!, byId.get(id)!.radiusKm);

  it('Erdmond 256, Phoebe und Himalia 4096', () => {
    expect(seg('moon')).toBe(256);
    expect(seg('phoebe')).toBe(4096);
    expect(seg('himalia')).toBe(4096);
  });

  it('immer Zweierpotenz im Bereich; Sagitta real < 0,1 r_Mond, sofern N nicht am Maximum klemmt', () => {
    for (const m of moons) {
      const n = seg(m.id);
      expect(Math.log2(n) % 1, m.id).toBe(0);
      expect(n).toBeGreaterThanOrEqual(256);
      expect(n).toBeLessThanOrEqual(4096);
      const sagittaKm = (m.orbit!.a[0] * (1 + m.orbit!.e[0]) * AU_KM * (Math.PI / n) ** 2) / 2;
      if (n < 4096) expect(sagittaKm, m.id).toBeLessThan(0.1 * m.radiusKm);
    }
  });

  it('halb so viele Segmente reichen nicht (kleinste Zweierpotenz), außer am Minimum', () => {
    for (const m of moons) {
      const n = seg(m.id);
      if (n === 256) continue;
      const sagittaKm = (m.orbit!.a[0] * (1 + m.orbit!.e[0]) * AU_KM * (Math.PI / (n / 2)) ** 2) / 2;
      expect(sagittaKm, m.id).toBeGreaterThanOrEqual(0.1 * m.radiusKm);
    }
  });
});

describe('Neubauregel', () => {
  it('höchstens 30 Tage; schnell präzedierende Monde früher (1° / schnellste Rate)', () => {
    for (const m of moons) expect(moonRebuildDays(m.orbit!), m.id).toBeLessThanOrEqual(30);
    // Erdmond: Ω̇ = −1935,5 °/Jh → 1° nach ≈ 18,9 d
    expect(moonRebuildDays(byId.get('moon')!.orbit!)).toBeCloseTo(36525 / 4067.630847, 6); // ϖ̇ ist schneller als Ω̇
    // Mond ohne Drift: nur die 30-Tage-Grenze
    const still = { ...byId.get('moon')!.orbit!, longNode: [0, 0], longPeri: [0, 0] } as never;
    expect(moonRebuildDays(still)).toBe(30);
  });

  it('veraltet nach mehr als rebuildDays in beide Richtungen (Datumssprung)', () => {
    expect(moonLineStale(100, 100, 10)).toBe(false);
    expect(moonLineStale(110, 100, 10)).toBe(false);
    expect(moonLineStale(110.1, 100, 10)).toBe(true);
    expect(moonLineStale(89.9, 100, 10)).toBe(true);
    expect(moonLineStale(0, -Infinity, 10)).toBe(true);
  });
});

describe('Mondlinie am Elternkörper verankert', () => {
  it('Szenen-Versatz der Punkte bleibt klein gegen den Abstand zur Sonne (float32-unkritisch, real)', () => {
    const phoebe = byId.get('phoebe')!;
    const pts: Vec3[] = [heliocentricPosition(phoebe.orbit!, JD_J2000)];
    const off = sceneMoonOffset(pts[0], parentOf(phoebe).radiusKm, REAL);
    expect(Math.hypot(...off)).toBeLessThan(1); // ≪ Saturn-Sonnenabstand ≈ 76 Einheiten
  });
});

describe('focusedSystemId', () => {
  it('Planet → eigenes System, Mond → Elternsystem, Übersicht → keins', () => {
    expect(focusedSystemId(byId.get('saturn'))).toBe('saturn');
    expect(focusedSystemId(byId.get('titan'))).toBe('saturn');
    expect(focusedSystemId(undefined)).toBeNull();
  });

  it('Saturn-Fokus zeigt weder Nereid noch Uranus-Monde (komprimiert ragen deren Detailradien bis Saturn)', () => {
    const system = focusedSystemId(byId.get('saturn'));
    const foreign = moons.filter((m) => m.parent === 'neptune' || m.parent === 'uranus');
    expect(foreign.length).toBeGreaterThan(0);
    for (const m of foreign) expect(isMoonDetailVisible(0, Infinity, m.parent === system), m.id).toBe(false);
  });
});
