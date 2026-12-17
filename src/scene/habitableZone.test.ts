import { describe, expect, it } from 'vitest';
import { COMPRESSED, REAL, sceneDistance } from '../scale';
import { createHabitableZone, updateHabitableZone } from './habitableZone';

describe('habitableZone', () => {
  it('Radien = sceneDistance, folgt dem Maßstab, liegt in der Ebene y = 0', () => {
    const m = createHabitableZone(0.95, 1.676, COMPRESSED);
    const radii = () => {
      const p = m.geometry.attributes.position;
      const r = Array.from({ length: p.count }, (_, i) => Math.hypot(p.getX(i), p.getZ(i)));
      return [Math.min(...r), Math.max(...r)];
    };
    const [i, o] = radii();
    expect(i).toBeCloseTo(sceneDistance(0.95, COMPRESSED), 5);
    expect(o).toBeCloseTo(sceneDistance(1.676, COMPRESSED), 5);
    for (let k = 0; k < m.geometry.attributes.position.count; k++) expect(m.geometry.attributes.position.getY(k)).toBeCloseTo(0, 5);
    updateHabitableZone(m, 0.95, 1.676, REAL);
    expect(radii()[1]).toBeCloseTo(sceneDistance(1.676, REAL), 5);
  });
});
