import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { isOccluded, isOccludedByRing, type RingDisc } from './occlusion';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const eye = v(0, 0, 10);

describe('isOccluded', () => {
  it('erkennt eine Kugel zwischen Auge und Punkt', () => {
    expect(isOccluded(eye, v(0, 0, -10), [{ center: v(0, 0, 0), radius: 1 }])).toBe(true);
  });

  it('ignoriert Kugeln hinter dem Punkt, hinter dem Auge und neben dem Strahl', () => {
    const p = v(0, 0, 0);
    expect(isOccluded(eye, p, [{ center: v(0, 0, -5), radius: 1 }])).toBe(false);
    expect(isOccluded(eye, p, [{ center: v(0, 0, 20), radius: 1 }])).toBe(false);
    expect(isOccluded(eye, p, [{ center: v(3, 0, 5), radius: 1 }])).toBe(false);
  });

  it('streifender Strahl knapp außerhalb des Radius verdeckt nicht', () => {
    expect(isOccluded(eye, v(1.01, 0, -10), [{ center: v(1.01 / 2 + 1.0, 0, 0), radius: 0.5 }])).toBe(false);
  });

  it('Auge innerhalb einer Kugel gilt nicht als verdeckt', () => {
    expect(isOccluded(eye, v(0, 0, 0), [{ center: v(0, 0, 10), radius: 2 }])).toBe(false);
  });
});

describe('isOccludedByRing', () => {
  // Ring in der XZ-Ebene um den Ursprung, Radien 2…4
  const ring = (over: Partial<RingDisc> = {}): RingDisc => ({ center: v(0, 0, 0), normal: v(0, 1, 0), inner: 2, outer: 4, ...over });
  const eyeAbove = v(0, 10, 10);

  it('Label hinter dem Ring (Ebene zwischen Auge und Punkt) ist verdeckt', () => {
    expect(isOccludedByRing(eyeAbove, v(0, -3, -6), [ring()])).toBe(true); // Schnitt bei (0, 0, −2,3), r ≈ 2,3
  });

  it('Strahl durch die Lücke innen bzw. außerhalb des Rings verdeckt nicht', () => {
    expect(isOccludedByRing(eyeAbove, v(0, -10, 0), [ring()])).toBe(false); // Schnitt bei (0, 0, 5), r = 5 > outer
    expect(isOccludedByRing(v(0, 10, 0), v(0, -10, 0), [ring()])).toBe(false); // r = 0 < inner
    expect(isOccludedByRing(v(8, 10, 0), v(8, -10, 0), [ring()])).toBe(false); // r = 8 > outer
  });

  it('Ring hinter dem Label verdeckt nicht', () => {
    expect(isOccludedByRing(eyeAbove, v(3, 5, 3), [ring()])).toBe(false);
  });

  it('Strahl parallel zur Ringebene verdeckt nicht', () => {
    expect(isOccludedByRing(v(-10, 0, 0), v(10, 0, 0), [ring()])).toBe(false);
  });

  it('Ring ohne geladene Textur (solid = false) verdeckt nicht', () => {
    expect(isOccludedByRing(v(3, 10, 0), v(3, -10, 0), [ring({ solid: false })])).toBe(false);
    expect(isOccludedByRing(v(3, 10, 0), v(3, -10, 0), [ring({ solid: true })])).toBe(true);
  });

  it('berücksichtigt Mittelpunkt und geneigte Normale', () => {
    const tilted = ring({ center: v(5, 0, 0), normal: v(1, 0, 0) }); // Scheibe in der YZ-Ebene bei x = 5
    expect(isOccludedByRing(v(10, 3, 0), v(0, 3, 0), [tilted])).toBe(true); // r = 3
    expect(isOccludedByRing(v(10, 6, 0), v(0, 6, 0), [tilted])).toBe(false); // r = 6
  });
});
