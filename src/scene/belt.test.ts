import type { BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import beltJson from '../../public/data/belt.json';
import { COMPRESSED, REAL, toScene } from '../scale';
import { propagateBelt, type BeltData } from '../sim/belt';
import { createBeltPoints } from './belt';

const data = beltJson as BeltData;

describe('Gürtel-Punkte', () => {
  it('rechnet nur bei geändertem jd oder Maßstab neu', () => {
    const b = createBeltPoints(data);
    const attr = b.points.geometry.getAttribute('position') as BufferAttribute;
    b.update(2461200, COMPRESSED, 1);
    const v = attr.version;
    b.update(2461200, COMPRESSED, 1);
    expect(attr.version).toBe(v);
    b.update(2461201, COMPRESSED, 1);
    expect(attr.version).toBe(v + 1);
    b.update(2461201, REAL, 2);
    expect(attr.version).toBe(v + 2);
  });
  it('Szenenposition = toScene(propagateBelt) (Float32)', () => {
    const b = createBeltPoints(data);
    b.update(2461500, COMPRESSED, 1);
    const au = new Float64Array(3 * data.count);
    propagateBelt(data, 2461500, au);
    const attr = b.points.geometry.getAttribute('position') as BufferAttribute;
    for (const i of [0, 1234, 4999]) {
      const ref = toScene([au[3 * i], au[3 * i + 1], au[3 * i + 2]], COMPRESSED);
      expect(attr.getX(i)).toBeCloseTo(ref[0], 4);
      expect(attr.getY(i)).toBeCloseTo(ref[1], 4);
      expect(attr.getZ(i)).toBeCloseTo(ref[2], 4);
    }
  });
});
