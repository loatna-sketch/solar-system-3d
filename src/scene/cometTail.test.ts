import { describe, expect, it } from 'vitest';
import { COMPRESSED, REAL, toScene } from '../scale';
import { comets } from '../data/bodies';
import { tailLengthAu } from '../sim/comet';
import type { Vec3 } from '../sim/kepler';
import { createCometTail, tailPose } from './cometTail';
import * as THREE from 'three';

const angle = (a: Vec3, b: Vec3) => {
  const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b));
  return Math.acos(Math.min(1, Math.max(-1, c)));
};
const hb = comets.find((c) => c.id === 'hale-bopp')!;
const p: Vec3 = [0.5, -0.6, 0.3]; // r ≈ 0,84 AU

describe('tailPose', () => {
  it.each([COMPRESSED, REAL])('Achse parallel zu p (von der Sonne weg, < 1e-6 rad)', (cfg) => {
    const pose = tailPose(p, hb.tailAu1, cfg);
    expect(pose.visible).toBe(true);
    expect(angle(pose.direction, toScene(p, cfg))).toBeLessThan(1e-6);
  });
  it('Länge REAL = L · distanceFactor (rel. < 1e-9)', () => {
    const r = Math.hypot(...p);
    const pose = tailPose(p, hb.tailAu1, REAL);
    expect(Math.abs(pose.length / (tailLengthAu(hb.tailAu1, r) * REAL.distanceFactor) - 1)).toBeLessThan(1e-9);
  });
  it('komprimiert kürzer als real', () => {
    expect(tailPose(p, hb.tailAu1, COMPRESSED).length).toBeLessThan(tailPose(p, hb.tailAu1, REAL).length);
  });
  it('r < 0,3 AU: Länge endlich (Klemmung)', () => {
    const pose = tailPose([0.2, 0, 0], hb.tailAu1, COMPRESSED);
    expect(pose.visible).toBe(true);
    expect(Number.isFinite(pose.length)).toBe(true);
  });
  it('r = 5,1 AU → unsichtbar; 4 AU → blass, aber sichtbar', () => {
    expect(tailPose([5.1, 0, 0], hb.tailAu1, COMPRESSED).visible).toBe(false);
    const far = tailPose([4, 0, 0], 10, COMPRESSED);
    expect(far.visible).toBe(true);
    expect(far.opacity).toBeGreaterThan(0);
    expect(far.opacity).toBeLessThan(1);
  });
});

describe('createCometTail', () => {
  it('aus ab 5 AU und wenn der Komet unsichtbar ist (Sandbox); sonst am Kern ausgerichtet', () => {
    const t = createCometTail();
    const anchor = new THREE.Vector3(1, 2, 3);
    t.update(p, hb.tailAu1, COMPRESSED, anchor, true);
    expect(t.mesh.visible).toBe(true);
    expect(t.mesh.position.toArray()).toEqual([1, 2, 3]);
    t.update(p, hb.tailAu1, COMPRESSED, anchor, false);
    expect(t.mesh.visible).toBe(false);
    t.update([6, 0, 0], hb.tailAu1, COMPRESSED, anchor, true);
    expect(t.mesh.visible).toBe(false);
  });
  it('Kegel: 16 Segmente, additiv, ohne Tiefenschreiben, nicht wählbar', () => {
    const t = createCometTail();
    const m = t.mesh.material as THREE.MeshBasicMaterial;
    expect(t.mesh.geometry.getIndex()!.count).toBe(16 * 3);
    expect(m.blending).toBe(THREE.AdditiveBlending);
    expect(m.depthWrite).toBe(false);
    const hits: THREE.Intersection[] = [];
    t.mesh.raycast(new THREE.Raycaster(), hits);
    expect(hits).toHaveLength(0);
  });
});
