import { describe, expect, it } from 'vitest';
import { COMPRESSED, toScene } from '../scale';
import type { Vec3 } from '../sim/kepler';
import { TRAIL_CAPACITY, TrailBuffer, createTrails, keplerPeriodDays, trailSpacingDays } from './trails';

describe('TrailBuffer', () => {
  it('liefert Punkte in Reihenfolge ältester → neuester', () => {
    const b = new TrailBuffer(4);
    for (let i = 0; i < 3; i++) b.push(i, 10 * i, 0);
    expect(b.count).toBe(3);
    expect([0, 1, 2].map((i) => b.get(i)[0])).toEqual([0, 1, 2]);
  });

  it('Überlauf: ältester Punkt fällt weg, Reihenfolge bleibt', () => {
    const b = new TrailBuffer(4);
    for (let i = 0; i < 10; i++) b.push(i, -i, 2 * i);
    expect(b.count).toBe(4);
    expect([0, 1, 2, 3].map((i) => b.get(i))).toEqual([6, 7, 8, 9].map((i) => [i, -i, 2 * i]));
  });

  it('Standardkapazität 1024', () => {
    const b = new TrailBuffer();
    for (let i = 0; i < 3000; i++) b.push(i, 0, 0);
    expect(TRAIL_CAPACITY).toBe(1024);
    expect(b.count).toBe(1024);
    expect(b.get(0)[0]).toBe(3000 - 1024);
    expect(b.get(1023)[0]).toBe(2999);
  });

  it('offer: Abstand ≥ Schwelle, in beiden Zeitrichtungen', () => {
    const b = new TrailBuffer(8);
    const p: Vec3 = [1, 2, 3];
    expect(b.offer(100, p, 10)).toBe(true); // erster Punkt immer
    expect(b.offer(105, p, 10)).toBe(false);
    expect(b.offer(109.99, p, 10)).toBe(false);
    expect(b.offer(110, p, 10)).toBe(true);
    expect(b.offer(101, p, 10)).toBe(false); // rückwärts: 9 d seit dem letzten
    expect(b.offer(100, p, 10)).toBe(true); // 10 d rückwärts
    expect(b.count).toBe(3);
  });

  it('clear leert und setzt die Zeit zurück', () => {
    const b = new TrailBuffer(4);
    b.offer(5, [1, 1, 1], 1);
    b.clear();
    expect(b.count).toBe(0);
    expect(b.lastJd).toBeNull();
    expect(b.offer(5, [1, 1, 1], 1)).toBe(true);
  });
});

describe('Abstand P/256', () => {
  it('Erde: 365,25 d / 256; ohne Umlaufzeit 30 d', () => {
    expect(trailSpacingDays(keplerPeriodDays(1))).toBeCloseTo(365.25 / 256, 12);
    expect(trailSpacingDays()).toBe(30);
    expect(trailSpacingDays(0)).toBe(30);
  });
});

describe('createTrails', () => {
  const positions = new Map<string, Vec3>();
  it('zeichnet gesammelte Punkte plus die aktuelle Position, relativ zum Anker', () => {
    const trails = createTrails([{ id: 'earth', color: '#4f8fd6', periodDays: 365.25 }]);
    const spacing = trailSpacingDays(365.25);
    const anchor: Vec3 = [0.5, 0, 0];
    for (let i = 0; i < 5; i++) {
      positions.set('earth', [1 + 0.01 * i, 0, 0]);
      trails.update(i * spacing, positions, COMPRESSED, 0, anchor);
    }
    const line = trails.group.children[0] as import('three').Line;
    expect(line.geometry.drawRange.count).toBe(6); // 5 Punkte + aktuelle Position
    const arr = line.geometry.getAttribute('position').array as Float32Array;
    expect(arr[0] + anchor[0]).toBeCloseTo(toScene([1, 0, 0], COMPRESSED)[0], 6);
    expect(arr[3 * 5] + anchor[0]).toBeCloseTo(toScene([1.04, 0, 0], COMPRESSED)[0], 6);
    // Ankerwechsel ohne neuen Punkt schreibt die Vertices neu
    const anchor2: Vec3 = [2, 1, 0];
    trails.update(4 * spacing + 1e-3, positions, COMPRESSED, 0, anchor2);
    expect(arr[0] + anchor2[0]).toBeCloseTo(toScene([1, 0, 0], COMPRESSED)[0], 6);
    trails.clear();
    expect(line.geometry.drawRange.count).toBe(0);
  });

  it('clear(id) leert nur die eine Spur (Besucherstern ersetzt)', () => {
    const trails = createTrails([{ id: 'earth', color: '#4f8fd6', periodDays: 365.25 }, { id: 'visitor', color: '#ffd27f' }]);
    const pos = new Map<string, Vec3>([['earth', [1, 0, 0]], ['visitor', [-200, 15, 0]]]);
    trails.update(0, pos, COMPRESSED, 0, [0, 0, 0]);
    const [earth, visitor] = trails.group.children as import('three').Line[];
    expect(visitor.geometry.drawRange.count).toBe(2);
    trails.clear('visitor');
    expect(visitor.geometry.drawRange.count).toBe(0);
    expect(earth.geometry.drawRange.count).toBe(2);
  });
});
