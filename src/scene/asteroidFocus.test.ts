import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import beltJson from '../../public/data/belt.json';
import { REAL, toScene } from '../scale';
import { asteroidRadiusKm, beltPosition, type BeltData } from '../sim/belt';
import { heliocentricPosition, orbitPoints } from '../sim/kepler';
import { asteroidLabel, createAsteroidFocus } from './asteroidFocus';
import { createBeltPoints } from './belt';
import { updateOrbitLine } from './createBody';
import type { TextureSource } from './textures';

const belt = beltJson as BeltData;
// Tests laufen ohne DOM; das Label braucht nur ein Element mit style/dataset/textContent
beforeAll(() => {
  vi.stubGlobal('document', { createElement: () => ({ style: {}, dataset: {}, className: '', textContent: '', setAttribute() {}, addEventListener() {} }) });
});
const noTextures: TextureSource = () => new Promise<THREE.Texture>(() => {});
const countNodes = (o: THREE.Object3D): number => 1 + o.children.reduce((n, c) => n + countNodes(c), 0);

describe('Fokus-Asteroid', () => {
  it('ist zunächst verborgen, show setzt Radius (H, p 0,15), Bahn und Label', () => {
    const f = createAsteroidFocus(noTextures);
    expect(f.root.visible).toBe(false);
    expect(f.line.visible).toBe(false);
    const i = belt.num.indexOf(4);
    f.show(belt, i);
    expect(f.root.visible && f.line.visible).toBe(true);
    expect(f.data.radiusKm).toBeCloseTo(asteroidRadiusKm(belt.H[i]), 9);
    expect(f.data.radiusKm).toBeGreaterThan(350); // Durchmesser 700–800 km
    expect(f.data.radiusKm).toBeLessThan(400);
    expect(f.label.textContent).toBe(asteroidLabel(4, 'Vesta', f.data.radiusKm));
    expect(f.label.textContent).toContain('≈');
    expect(f.label.dataset.id).toBe('asteroid:4');
  });
  it('wird wiederverwendet: gleiche Kugel, Linie, Wurzel; keine neuen Objekte', () => {
    const f = createAsteroidFocus(noTextures);
    const { root, sphere, line, label } = f;
    const nodes = countNodes(root);
    f.show(belt, belt.num.indexOf(4));
    f.show(belt, belt.num.indexOf(10));
    expect([f.root, f.sphere, f.line, f.label]).toEqual([root, sphere, line, label]);
    expect(countNodes(f.root)).toBe(nodes);
    expect(root.children.filter((c) => (c as THREE.Mesh).isMesh)).toHaveLength(1);
    expect(f.num).toBe(10);
    expect(f.label.textContent).toContain('10 Hygiea');
    f.hide();
    expect(f.num).toBeNull();
    expect(f.root.visible).toBe(false);
  });
  it('Position stimmt mit heliocentricPosition überein (< 1e-9 AU)', () => {
    const f = createAsteroidFocus(noTextures);
    const i = belt.num.indexOf(4);
    f.show(belt, i);
    for (const jd of [2451545, 2461200.5, 2470000]) {
      const p = beltPosition(belt, i, jd);
      const ref = heliocentricPosition(f.data.orbit!, jd);
      for (let k = 0; k < 3; k++) expect(Math.abs(p[k] - ref[k])).toBeLessThan(1e-9);
    }
  });
  it('REAL: Fokus liegt in double auf der Bahnlinie; die Float32-Punkte liegen weiter daneben', () => {
    const jd = 2461500;
    const i = belt.num.indexOf(4);
    const f = createAsteroidFocus(noTextures);
    f.show(belt, i);
    const pos = toScene(beltPosition(belt, i, jd), REAL);
    f.root.position.set(...pos);
    // Bahnlinie wie im Betrieb: Anker = Fokus, Vertices relativ dazu (float32), line.position = Anker
    const pts = orbitPoints(f.data.orbit!, jd, 4096).map((p) => toScene(p, REAL));
    updateOrbitLine(f.line, pts, pos);
    const attr = f.line.geometry.getAttribute('position');
    // Absolute Vertexpositionen (double: Anker + float32-Offset) gegen die exakten Bahnpunkte
    let nearest = Infinity;
    for (let v = 0; v < pts.length; v++) {
      const abs = [0, 1, 2].map((k) => f.line.position.getComponent(k) + (k === 0 ? attr.getX(v) : k === 1 ? attr.getY(v) : attr.getZ(v)));
      for (let k = 0; k < 3; k++) expect(Math.abs(abs[k] - pts[v][k])).toBeLessThan(1e-6 * Math.max(1, Math.abs(pts[v][k] - pos[k])));
      nearest = Math.min(nearest, Math.hypot(abs[0] - pos[0], abs[1] - pos[1], abs[2] - pos[2]));
    }
    // Abstand zum nächsten der 4096 Bahnpunkte ≤ halber Punktabstand (Bahnumfang ≈ 2π·2,4 AU·8 Einheiten / 4096)
    expect(nearest).toBeLessThan((2 * Math.PI * 2.7 * 8) / 4096);
    // Float32-Punkt des Gürtels: Fehler ≈ 6e-8 × |Position| ≫ Fehler des Fokus (double)
    const b = createBeltPoints(belt);
    b.update(jd, REAL, 1);
    const a32 = b.points.geometry.getAttribute('position');
    const err32 = Math.hypot(a32.getX(i) - pos[0], a32.getY(i) - pos[1], a32.getZ(i) - pos[2]);
    expect(err32).toBeGreaterThan(0);
    expect(err32).toBeLessThan(1e-5);
    expect(f.root.position.x).toBe(pos[0]); // Three-Vektor ist double: exakt
  });
});
