import { describe, expect, it } from 'vitest';
import { fromParallax } from './parallax';

describe('fromParallax', () => {
  it('d = 1000 / plx', () => {
    expect(fromParallax(100, 1)!.distancePc).toBeCloseTo(10, 12);
  });
  it('„≈“-Regel: unsicher erst bei σ/plx > 10 %', () => {
    expect(fromParallax(10, 0.99)!.uncertain).toBe(false);
    expect(fromParallax(10, 1)!.uncertain).toBe(false);
    expect(fromParallax(10, 1.01)!.uncertain).toBe(true);
  });
  it('unbrauchbare Werte → null', () => {
    for (const [p, e] of [[null, 1], [1, null], [0, 1], [-1, 1], [NaN, 1], [1, -1]] as const) expect(fromParallax(p, e)).toBeNull();
  });
});
