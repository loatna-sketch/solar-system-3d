import { describe, expect, it } from 'vitest';
import {
  VIEW_CLEARANCE_RAD,
  clearViewDirection,
  easeInOutCubic,
  fitDistance,
  focusDistance,
  minZoomDistance,
  viewBlocked,
  type Point,
  type ViewSphere,
} from './cameraMath';

describe('easeInOutCubic', () => {
  it('startet bei 0, endet bei 1, ist symmetrisch um 0,5', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    expect(easeInOutCubic(0.25) + easeInOutCubic(0.75)).toBeCloseTo(1);
  });

  it('ist monoton und klemmt außerhalb [0, 1]', () => {
    let prev = -1;
    for (let t = 0; t <= 1; t += 0.01) {
      const v = easeInOutCubic(t);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(easeInOutCubic(-3)).toBe(0);
    expect(easeInOutCubic(7)).toBe(1);
  });
});

describe('fitDistance', () => {
  const DEG = Math.PI / 180;

  it('braucht im Hochformat mehr Abstand als im Querformat', () => {
    expect(fitDistance(45, 50, 0.5)).toBeGreaterThan(fitDistance(45, 50, 16 / 9));
  });

  it.each([0.5, 1, 16 / 9, 3])('Kugel passt bei Seitenverhältnis %s horizontal und vertikal ins Bild', (aspect) => {
    const r = 45;
    const fov = 50;
    const d = fitDistance(r, fov, aspect);
    const angularRadius = Math.asin(r / d);
    const halfV = (fov / 2) * DEG;
    const halfH = Math.atan(Math.tan(halfV) * aspect);
    expect(angularRadius).toBeLessThanOrEqual(halfV);
    expect(angularRadius).toBeLessThanOrEqual(halfH);
    // und nicht unnötig weit weg (Rand ≤ 10 %)
    expect(angularRadius).toBeGreaterThan(Math.min(halfV, halfH) * 0.9);
  });
});

describe('Fokus-Abstände', () => {
  it('Betrachtungsabstand liegt außerhalb der Zoom-Grenze, die außerhalb des Körpers liegt', () => {
    expect(minZoomDistance(1)).toBeGreaterThan(1);
    expect(focusDistance(1)).toBeGreaterThan(minZoomDistance(1));
  });
});

describe('clearViewDirection (M12.5)', () => {
  const ORIGIN = { x: 0, y: 0, z: 0 };
  const length = (p: Point) => Math.hypot(p.x, p.y, p.z);
  const norm = (x: number, y: number, z: number): Point => ({ x: x / Math.hypot(x, y, z), y: y / Math.hypot(x, y, z), z: z / Math.hypot(x, y, z) });
  const camera = (d: Point, distance: number): Point => ({ x: d.x * distance, y: d.y * distance, z: d.z * distance });
  const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  /** Planet mit Radius 1 unter der Sonde in Höhe `altitude` (Mitte auf −X) */
  const planet = (altitude: number): ViewSphere => ({ center: { x: -(1 + altitude), y: 0, z: 0 }, radius: 1 });

  // Höhe über der Oberfläche und Flugabstand in Planetenradien, grob wie die Fälle im Browser
  const cases = [
    { name: 'Venus 1998-04-26', altitude: 0.05, distance: 0.9 },
    { name: 'Erde 1999-08-18', altitude: 0.2, distance: 0.9 },
    { name: 'Saturn 2004-07-01', altitude: 0.3, distance: 0.6 },
    { name: 'Grand Finale', altitude: 0.01, distance: 0.6 },
  ];

  it.each(cases)('$name: freie Sicht, Kamera außerhalb, Abstand unverändert', ({ altitude, distance }) => {
    const sphere = planet(altitude);
    for (const preferred of [norm(-1, 0, 0), norm(-1, 0.3, 0.2), norm(-1, 0, -1)]) {
      expect(viewBlocked(ORIGIN, preferred, distance, sphere)).toBe(true);
      const d = clearViewDirection(ORIGIN, preferred, distance, [sphere]);
      expect(length(d)).toBeCloseTo(1, 12);
      expect(viewBlocked(ORIGIN, d, distance, sphere)).toBe(false);
      expect(gap(camera(d, distance), sphere.center)).toBeGreaterThan(sphere.radius);
      // Nur so weit wie nötig: Winkel zur Planetenmitte = scheinbarer Radius + Abstand zum Rand
      expect(Math.acos(-d.x)).toBeCloseTo(Math.asin(1 / (1 + altitude)) + VIEW_CLEARANCE_RAD, 9);
    }
  });

  it('dreht zur Seite der bisherigen Kamera', () => {
    const d = clearViewDirection(ORIGIN, norm(-1, 0, 0.1), 0.9, [planet(0.1)]);
    expect(d.z).toBeGreaterThan(0);
    expect(d.y).toBeCloseTo(0, 12);
  });

  it('ohne Verdeckung bleibt die Richtung dieselbe', () => {
    const spheres = [planet(0.1), { center: { x: 50, y: 0, z: 0 }, radius: 1 }];
    for (const preferred of [norm(1, 0, 0), norm(0, 1, 0), norm(-0.2, 1, 0)]) {
      expect(clearViewDirection(ORIGIN, preferred, 0.9, spheres)).toBe(preferred);
    }
    // Planet weiter weg als die Kamera: keine Verdeckung, auch in Blickrichtung
    const away = norm(-1, 0, 0);
    expect(clearViewDirection(ORIGIN, away, 0.9, [planet(2)])).toBe(away);
  });

  it('weicht auch zwei Kugeln aus (Planet und Mond)', () => {
    const spheres = [planet(0.1), { center: { x: 0, y: 0.5, z: 0 }, radius: 0.2 }];
    const d = clearViewDirection(ORIGIN, norm(-1, 0.2, 0), 0.9, spheres);
    for (const s of spheres) expect(viewBlocked(ORIGIN, d, 0.9, s)).toBe(false);
  });

  it('Ziel in der Kugel: Kamera von der Mitte weg', () => {
    const d = clearViewDirection(ORIGIN, norm(0, 0, 1), 0.9, [{ center: { x: -0.5, y: 0, z: 0 }, radius: 1 }]);
    expect(d.x).toBeCloseTo(1, 12);
  });

  it('Sonderfall Kamera genau gegenüber: feste Seite, kein NaN', () => {
    for (const center of [{ x: -1.1, y: 0, z: 0 }, { x: 0, y: -1.1, z: 0 }]) {
      const d = clearViewDirection(ORIGIN, norm(center.x, center.y, center.z), 0.9, [{ center, radius: 1 }]);
      expect(length(d)).toBeCloseTo(1, 12);
      expect(viewBlocked(ORIGIN, d, 0.9, { center, radius: 1 })).toBe(false);
    }
  });
});
