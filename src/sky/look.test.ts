import { describe, expect, it } from 'vitest';
import { horizontalOf } from '../sim/sky';
import { ALTITUDE_MAX_DEG, ALTITUDE_MIN_DEG, FOV_MAX_DEG, FOV_MIN_DEG, clampLook, directionOf, dragLook, startLook, zoomLook, turnLook, resetLook, START_ALTITUDE_DEG, START_FOV_DEG, START_FOV_PORTRAIT_DEG } from './look';

const expectVector = (actual: readonly number[], expected: readonly number[]) => expected.forEach((v, i) => expect(Math.abs(actual[i] - v)).toBeLessThan(1e-9));

describe('directionOf', () => {
  it.each([
    ['Nord', 0, 0, [0, 0, -1]],
    ['Ost', 90, 0, [1, 0, 0]],
    ['Süd', 180, 0, [0, 0, 1]],
    ['West', 270, 0, [-1, 0, 0]],
    ['Zenit', 123, 90, [0, 1, 0]],
  ])('%s', (_name, az, alt, expected) => expectVector(directionOf(az, alt), expected));

  it('passt zu den Achsen aus `horizontalOf`', () => {
    const { azimuthDeg, altitudeDeg } = horizontalOf([0.4, -0.7, 0.2], 2461400.4, { lat: 48.21, lon: 16.37 });
    const [x, y, z] = directionOf(azimuthDeg, altitudeDeg);
    expect((Math.atan2(x, -z) * 180) / Math.PI).toBeCloseTo(azimuthDeg > 180 ? azimuthDeg - 360 : azimuthDeg, 9);
    expect((Math.asin(y) * 180) / Math.PI).toBeCloseTo(altitudeDeg, 9);
  });
});

describe('Start und Grenzen', () => {
  it('Start je Halbkugel und Format', () => {
    expect(startLook(48.21, false)).toEqual({ azimuthDeg: 180, altitudeDeg: 15, fovDeg: 60 });
    expect(startLook(-33.9, true)).toEqual({ azimuthDeg: 0, altitudeDeg: 15, fovDeg: 75 });
  });

  it('Höhe und Bildwinkel werden geklemmt, der Azimut läuft um', () => {
    expect(clampLook({ azimuthDeg: -10, altitudeDeg: 120, fovDeg: 1 })).toEqual({ azimuthDeg: 350, altitudeDeg: ALTITUDE_MAX_DEG, fovDeg: FOV_MIN_DEG });
    expect(clampLook({ azimuthDeg: 370, altitudeDeg: -80, fovDeg: 500 })).toEqual({ azimuthDeg: 10, altitudeDeg: ALTITUDE_MIN_DEG, fovDeg: FOV_MAX_DEG });
    const start = startLook(48, false);
    expect(zoomLook(start, 100).fovDeg).toBe(FOV_MAX_DEG);
    expect(zoomLook(start, 0.001).fovDeg).toBe(FOV_MIN_DEG);
    expect(dragLook(start, 0, 1e5, 800).altitudeDeg).toBe(ALTITUDE_MAX_DEG);
    expect(dragLook(start, 0, -1e5, 800).altitudeDeg).toBe(ALTITUDE_MIN_DEG);
  });

  it('Der Himmel folgt dem Finger: nach rechts ziehen dreht nach links, nach unten ziehen hebt den Blick', () => {
    const start = startLook(48, false);
    const moved = dragLook(start, 10, 10, 800);
    expect(moved.azimuthDeg).toBeLessThan(start.azimuthDeg);
    expect(moved.altitudeDeg).toBeGreaterThan(start.altitudeDeg);
  });
});

describe('turnLook (Blickziel)', () => {
  const from = { azimuthDeg: 350, altitudeDeg: 15, fovDeg: 60 };
  it('beginnt am Start und endet auf dem Körper, Bildwinkel bleibt', () => {
    expect(turnLook(from, 20, 40, 0)).toEqual(from);
    expect(turnLook(from, 20, 40, 1)).toEqual({ azimuthDeg: 20, altitudeDeg: 40, fovDeg: 60 });
    expect(turnLook(from, 20, 40, 2)).toEqual(turnLook(from, 20, 40, 1));
  });
  it('nimmt den kürzeren Weg über Norden und klemmt die Höhe am Zenit', () => {
    expect(turnLook(from, 20, 15, 0.5).azimuthDeg).toBeCloseTo(5, 9);
    expect(turnLook({ ...from, azimuthDeg: 10 }, 340, 15, 0.5).azimuthDeg).toBeCloseTo(355, 9);
    expect(turnLook(from, 0, 90, 1).altitudeDeg).toBe(89.9);
  });
});

describe('resetLook („Süden“, M16.12)', () => {
  it.each([
    // Breite, Fenster, Azimut, Bildwinkel
    ['Wien, Desktop', 48.21, 1280, 800, 180, START_FOV_DEG],
    ['Wien, Handy hochkant', 48.21, 390, 780, 180, START_FOV_PORTRAIT_DEG],
    ['Handy quer', 48.21, 780, 390, 180, START_FOV_DEG],
    ['breites Hochformat', 48.21, 900, 1200, 180, START_FOV_DEG],
    ['Südhalbkugel: Norden', -33.93, 1280, 800, 0, START_FOV_DEG],
  ])('%s', (_name, lat, width, height, azimuthDeg, fovDeg) => {
    expect(resetLook(lat, width, height)).toEqual({ azimuthDeg, altitudeDeg: START_ALTITUDE_DEG, fovDeg });
  });
});
