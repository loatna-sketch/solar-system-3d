import { describe, expect, it } from 'vitest';
import { COMPRESSED, REAL, toScene } from '../scale';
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

describe('createTrails: inkrementelles Schreiben (M8.9)', () => {
  type L = import('three').Line;
  const spec = { id: 'earth', color: '#4f8fd6', periodDays: 365.25 };
  const spacing = trailSpacingDays(365.25);
  const pos = (i: number): Vec3 => [1 + 0.3 * Math.cos(i / 40), 0.3 * Math.sin(i / 40), 0.01 * Math.sin(i / 7)];
  /** Referenz: der alte Vollschreib-Weg (Ringpuffer ältester → neuester, dann die aktuelle Position) */
  const reference = (pts: Vec3[], current: Vec3, anchor: Vec3, cfg = COMPRESSED): number[] => {
    const out: number[] = [];
    for (const p of [...pts.slice(-TRAIL_CAPACITY), current]) {
      const s = toScene(p, cfg);
      out.push(s[0] - anchor[0], s[1] - anchor[1], s[2] - anchor[2]);
    }
    return out;
  };
  const window = (line: L): Float32Array => {
    const { start, count } = line.geometry.drawRange;
    return (line.geometry.getAttribute('position').array as Float32Array).subarray(3 * start, 3 * (start + count));
  };

  it('nach N Pushes (auch über Kapazität und Pufferende hinaus) gleich dem alten Vollschreiben', () => {
    const trails = createTrails([spec]);
    const line = trails.group.children[0] as L;
    const anchor: Vec3 = [0.25, 0, 0];
    const pts: Vec3[] = [];
    const m = new Map<string, Vec3>();
    for (let i = 0; i < 3300; i++) {
      pts.push(pos(i));
      m.set('earth', pos(i));
      trails.update(i * spacing, m, COMPRESSED, 0, anchor);
      if ([4, 1023, 1024, 1500, 2100, 2101, 3299].includes(i)) {
        const ref = reference(pts, pos(i), anchor);
        const w = window(line);
        expect(w.length).toBe(ref.length);
        for (let k = 0; k < ref.length; k++) expect(Math.abs(w[k] - ref[k])).toBeLessThan(1e-6);
      }
    }
  });

  it('ein Push überträgt neuen Punkt + Live-Vertex, ein Frame ohne Push nur den Live-Vertex', () => {
    const trails = createTrails([spec]);
    const attr = (trails.group.children[0] as L).geometry.getAttribute('position') as import('three').BufferAttribute;
    const m = new Map<string, Vec3>([['earth', pos(0)]]);
    for (let i = 0; i < 10; i++) trails.update(i * spacing, new Map([['earth', pos(i)]]), COMPRESSED, 0, [0, 0, 0]);
    trails.update(9 * spacing + 0.01, m, COMPRESSED, 0, [0, 0, 0]); // kein Push
    expect(attr.updateRanges).toEqual([{ start: 3 * 10, count: 3 }]);
    trails.update(10 * spacing, m, COMPRESSED, 0, [0, 0, 0]); // Push: Punkt 10 und Live-Vertex 11
    expect(attr.updateRanges).toEqual([{ start: 3 * 10, count: 6 }]);
  });

  it('Maßstabswechsel bildet alle Punkte neu ab', () => {
    const trails = createTrails([spec]);
    const line = trails.group.children[0] as L;
    const pts: Vec3[] = [];
    for (let i = 0; i < 1200; i++) {
      pts.push(pos(i));
      trails.update(i * spacing, new Map([['earth', pos(i)]]), COMPRESSED, 0, [0, 0, 0]);
    }
    expect(line.geometry.drawRange.start).toBeGreaterThan(0); // Fenster ist gewandert
    trails.update(1199 * spacing + 0.01, new Map([['earth', pos(1199)]]), REAL, 1, [0, 0, 0]);
    const ref = reference(pts, pos(1199), [0, 0, 0], REAL);
    const w = window(line);
    expect(line.geometry.drawRange.start).toBe(0);
    expect(w.length).toBe(ref.length);
    for (let k = 0; k < ref.length; k++) expect(Math.abs(w[k] - ref[k])).toBeLessThan(1e-4 * Math.max(1, Math.abs(ref[k])));
  });

  it('Ankerwechsel nach Kompaktierung bildet alle Punkte neu ab; fehlende Position im Wechselframe heilt später', () => {
    const trails = createTrails([spec]);
    const line = trails.group.children[0] as L;
    const pts: Vec3[] = [];
    for (let i = 0; i < 1200; i++) {
      pts.push(pos(i));
      trails.update(i * spacing, new Map([['earth', pos(i)]]), COMPRESSED, 0, [0, 0, 0]);
    }
    const anchor2: Vec3 = [1, 0.5, 0];
    trails.update(1200 * spacing, new Map(), COMPRESSED, 0, anchor2); // keine Position im Wechselframe
    trails.update(1199 * spacing + 0.01, new Map([['earth', pos(1199)]]), COMPRESSED, 0, anchor2);
    const ref = reference(pts, pos(1199), anchor2);
    const w = window(line);
    expect(w.length).toBe(ref.length);
    for (let k = 0; k < ref.length; k++) expect(Math.abs(w[k] - ref[k])).toBeLessThan(1e-6);
  });
});

describe('createTrails: Sichtbarkeit je Körper (ADR 0010, M13.3)', () => {
  type L = import('three').Line;
  const specs = [{ id: 'earth', color: '#4f8fd6', periodDays: 365.25 }, { id: 'pluto', color: '#ccbbaa', periodDays: 90560 }];
  const spacing = trailSpacingDays(365.25);
  const at = (i: number) => new Map<string, Vec3>([['earth', [1 + 0.01 * i, 0, 0]], ['pluto', [30 + i, 0, 0]]]);

  it('verborgene Spur zeichnet weiter auf und ist nach dem Einblenden vollständig (ganzer Puffer wird übertragen)', () => {
    const run = (hideEarth: boolean) => {
      const trails = createTrails(specs);
      const [earth, pluto] = trails.group.children as L[];
      trails.setVisible(() => true);
      for (let i = 0; i < 20; i++) {
        if (i === 5) trails.setVisible((id) => !hideEarth || id !== 'earth');
        if (i === 15) {
          expect([earth.visible, pluto.visible]).toEqual([!hideEarth, true]);
          trails.setVisible(() => true);
        }
        trails.update(i * spacing, at(i), COMPRESSED, 0, [0, 0, 0]);
        if (i === 15 && hideEarth) expect((earth.geometry.getAttribute('position') as import('three').BufferAttribute).updateRanges).toEqual([]);
      }
      const { start, count } = earth.geometry.drawRange;
      return Array.from((earth.geometry.getAttribute('position').array as Float32Array).subarray(3 * start, 3 * (start + count)));
    };
    const hiddenInBetween = run(true);
    expect(hiddenInBetween).toEqual(run(false));
    expect(hiddenInBetween).toHaveLength(3 * 21);
  });

  it('ohne setVisible sind alle Spuren aus', () => {
    expect(createTrails(specs).group.children.map((l) => l.visible)).toEqual([false, false]);
  });
});
