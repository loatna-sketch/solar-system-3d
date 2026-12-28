import * as A from 'astronomy-engine';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bodies } from '../data/bodies';
import type { Vec3 } from '../sim/kepler';
import { angularDiameterDeg, horizontalOf, type Site } from '../sim/sky';
import { heliocentricPositions } from '../sim/system';
import { dateToJd } from '../sim/time';
import { directionOf } from './look';
import {
  behindDisc,
  createMoonAndSun,
  discDiameterPx,
  illuminatedFraction,
  lightDirection,
  MIN_DIAMETER_PX,
  MOON_DISTANCE,
  moonAxes,
  sphereRadius,
  SUN_DISTANCE,
  type SkyDisc,
} from './moonSun';

const DEG = Math.PI / 180;
const moonBody = bodies.find((b) => b.id === 'moon')!;
const sites: Record<string, Site> = { wien: { lat: 48.21, lon: 16.37 }, kapstadt: { lat: -33.93, lon: 18.48 }, quito: { lat: 0, lon: -78.45 } };
// 1951–2049 in Schritten von 409,3 Tagen: alle Phasen, Tages- und Nachtzeiten
const dates = Array.from({ length: 90 }, (_, i) => new Date(Date.UTC(1951, 0, 1) + i * 409.3 * 864e5));

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const angle = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) / DEG;

/** Geometrische Horizontkoordinaten wie in `skyView` (ohne Refraktion, wie das Orakel) */
function disc(id: 'sun' | 'moon', date: Date, site: Site): SkyDisc {
  const jd = dateToJd(date);
  const positions = heliocentricPositions(bodies, jd);
  const [earth, p] = [positions.get('earth')!, positions.get(id)!];
  const h = horizontalOf([p[0] - earth[0], p[1] - earth[1], p[2] - earth[2]], jd, site);
  const { radiusKm } = bodies.find((b) => b.id === id)!;
  const direction = directionOf(h.azimuthDeg, h.altitudeDeg);
  return { direction, geometric: direction, distanceAu: h.distanceAu, angularDeg: angularDiameterDeg(radiusKm, h.distanceAu) };
}

function oracle(body: A.Body, date: Date, site: Site) {
  const observer = new A.Observer(site.lat, site.lon, 0);
  const equator = A.Equator(body, date, observer, true, true);
  const horizon = A.Horizon(date, observer, equator.ra, equator.dec);
  return { direction: directionOf(horizon.azimuth, horizon.altitude), distanceAu: equator.dist };
}

/** größte Abweichung über alle Zeiten und Orte */
function worst(error: (date: Date, site: Site) => number): number {
  return Math.max(...dates.flatMap((date) => Object.values(sites).map((site) => error(date, site))));
}

describe('gegen astronomy-engine (1951–2049, drei Orte)', () => {
  it.each([
    ['sun', A.Body.Sun],
    ['moon', A.Body.Moon],
  ] as const)('Winkeldurchmesser %s < 1 %%', (id, body) => {
    const { radiusKm } = bodies.find((b) => b.id === id)!;
    const error = worst((date, site) => {
      const expected = angularDiameterDeg(radiusKm, oracle(body, date, site).distanceAu);
      return Math.abs(disc(id, date, site).angularDeg / expected - 1);
    });
    expect(error).toBeLessThan(0.01);
  });

  it('liegt bei Sonne und Mond um 0,5°', () => {
    const date = dates[0];
    for (const id of ['sun', 'moon'] as const) {
      expect(disc(id, date, sites.wien).angularDeg).toBeGreaterThan(0.48);
      expect(disc(id, date, sites.wien).angularDeg).toBeLessThan(0.57);
    }
  });

  const lightOf = (date: Date, site: Site) => {
    const [sun, moon] = [disc('sun', date, site), disc('moon', date, site)];
    return { moon, light: lightDirection(sun.direction, sun.distanceAu, moon.direction, moon.distanceAu) };
  };

  it('beleuchteter Anteil < 0,01', () => {
    const error = worst((date, site) => {
      const { light, moon } = lightOf(date, site);
      return Math.abs(illuminatedFraction(light, moon.direction) - A.Illumination(A.Body.Moon, date).phase_fraction);
    });
    expect(error).toBeLessThan(0.01);
  });

  it('der helle Rand zeigt zur Sonne (< 1°)', () => {
    /** Richtung von `direction` senkrecht zur Blickrichtung `view`: der Positionswinkel auf der Scheibe */
    const onDisc = (direction: Vec3, view: Vec3): Vec3 => {
      const v = direction.map((c, i) => c - dot(direction, view) * view[i]) as Vec3;
      return v.map((c) => c / Math.hypot(...v)) as Vec3;
    };
    const error = worst((date, site) => {
      const { light, moon } = lightOf(date, site);
      const [sunA, moonA] = [oracle(A.Body.Sun, date, site), oracle(A.Body.Moon, date, site)];
      return angle(onDisc(light, moon.direction), onDisc(sunA.direction, moonA.direction));
    });
    expect(error).toBeLessThan(1);
  });
});

describe('moonAxes', () => {
  it('ist rechtshändig und orthonormal', () => {
    const [x, y, z] = moonAxes(moonBody, dateToJd(dates[3]), sites.wien);
    for (const v of [x, y, z]) expect(Math.hypot(...v)).toBeCloseTo(1, 9);
    expect(dot(x, y)).toBeCloseTo(0, 9);
    expect(dot(x, [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]])).toBeCloseTo(1, 9);
  });

  // gebundene Rotation: Die Vorderseite (Nullmeridian) zeigt bis auf die Libration zum Beobachter
  it('zeigt die Vorderseite zur Erde', () => {
    const error = worst((date, site) => {
      const [meridian] = moonAxes(moonBody, dateToJd(date), site);
      return angle(meridian, disc('moon', date, site).direction.map((c) => -c) as Vec3);
    });
    expect(error).toBeLessThan(12);
  });
});

describe('Anzeigegröße', () => {
  it('hält mindestens 12 px ein', () => {
    expect(MIN_DIAMETER_PX).toBe(12);
    expect(discDiameterPx(0.52, 60, 800)).toBe(12);
    expect(discDiameterPx(0.52, 100, 390)).toBe(12);
  });

  it('wächst beim Hineinzoomen in echter Größe', () => {
    const px = discDiameterPx(0.52, 5, 800);
    expect(px).toBeCloseTo((800 * 0.52) / 5, 0);
  });

  it('gilt auf dem Schirm: die projizierte Kugel ist so breit wie verlangt', () => {
    const [fov, height] = [60, 800];
    const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 1000);
    const radius = sphereRadius(12, fov, height, MOON_DISTANCE);
    // Tangentenpunkt der Silhouette
    const s = radius / MOON_DISTANCE;
    const edge = new THREE.Vector3(0, radius * Math.sqrt(1 - s * s), -MOON_DISTANCE + radius * s).project(camera);
    expect(edge.y * height).toBeCloseTo(12, 6);
  });
});

describe('createMoonAndSun', () => {
  const at = (altitudeDeg: number, geometricDeg = altitudeDeg): SkyDisc => ({
    direction: directionOf(180, altitudeDeg),
    geometric: directionOf(180, geometricDeg),
    distanceAu: 1,
    angularDeg: 0.53,
  });
  const scene = createMoonAndSun('#9a9a9a');
  const [moon, sun, glow, light] = scene.objects;
  const axes = moonAxes(moonBody, dateToJd(dates[0]), sites.wien);

  it('stellt den Mond vor die Sonne und das Licht in Sonnenrichtung', () => {
    scene.set(at(30), at(10), axes);
    scene.layout(60, 800);
    expect(moon.position.length()).toBeCloseTo(MOON_DISTANCE, 6);
    expect(sun.position.length()).toBeCloseTo(SUN_DISTANCE, 6);
    expect(glow.position.distanceTo(sun.position)).toBe(0);
    expect(glow.scale.x).toBeGreaterThan(sun.scale.x);
    // gleiche Abstände: Richtung Mond → Sonne
    const expected = new THREE.Vector3(...at(30).direction).sub(new THREE.Vector3(...at(10).direction)).normalize();
    expect(light.position.distanceTo(expected)).toBeLessThan(1e-9);
  });

  it('rechnet das Licht ohne Refraktion', () => {
    scene.set(at(30, 29), at(10, 8), axes);
    const expected = new THREE.Vector3(...directionOf(180, 29)).sub(new THREE.Vector3(...directionOf(180, 8))).normalize();
    expect(light.position.distanceTo(expected)).toBeLessThan(1e-9);
  });

  it('zeigt eine Scheibe, solange ihr oberer Rand über dem Horizont steht', () => {
    scene.set(at(-0.2), at(-5), axes);
    const layout = scene.layout(60, 800);
    expect(layout.sun.visible).toBe(true);
    expect(glow.visible).toBe(true);
    expect(layout.moon.visible).toBe(false);
    expect(moon.visible).toBe(false);
  });

  it('lässt den Schein kurz nach Sonnenuntergang stehen', () => {
    scene.set(at(-1), at(-20), axes);
    expect(scene.layout(60, 800).sun.visible).toBe(false);
    expect(glow.visible).toBe(true);
    scene.set(at(-10), at(-20), axes);
    scene.layout(60, 800);
    expect(glow.visible).toBe(false);
  });

  it('verdeckt fernere Körper hinter der Scheibe, nähere nicht', () => {
    scene.set(at(30), at(10), axes);
    const { radiusRad } = scene.layout(60, 800).moon;
    expect(behindDisc(directionOf(180, 10.2), 2, at(10), radiusRad)).toBe(true);
    expect(behindDisc(directionOf(180, 10.2), 0.5, at(10), radiusRad)).toBe(false);
    expect(behindDisc(directionOf(180, 12), 2, at(10), radiusRad)).toBe(false);
  });
});
