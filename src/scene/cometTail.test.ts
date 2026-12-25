import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { comets } from '../data/bodies';
import { COMPRESSED, REAL, sceneRadius, toScene } from '../scale';
import { DUST_LENGTH_RATIO, tailLengthAu } from '../sim/comet';
import type { Vec3 } from '../sim/kepler';
import { COMA_MIN_NUCLEI, createCometTail, DUST_SEGMENTS, ION_SEGMENTS, tailSpine } from './cometTail';

const angle = (a: Vec3, b: Vec3) => {
  const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b));
  return Math.acos(Math.min(1, Math.max(-1, c)));
};
const hb = comets.find((c) => c.id === 'hale-bopp')!;
const p: Vec3 = [0.5, -0.6, 0.3]; // r ≈ 0,84 AU
const v: Vec3 = [0.4, 0.5, 0.1];

describe('tailSpine', () => {
  it.each([COMPRESSED, REAL])('Ionenachse gerade von der Sonne weg (< 1e-6 rad), Staub gekrümmt und zurückbleibend', (cfg) => {
    const s = tailSpine(p, v, hb, cfg);
    const out = toScene(p, cfg);
    for (const q of s.ion.slice(1)) expect(angle(q, out)).toBeLessThan(1e-6);
    const end = s.dust[DUST_SEGMENTS];
    expect(angle(end, out)).toBeGreaterThan(0.1);
    const motion = toScene(v, cfg); // nur Richtung
    // Anteil von `end` senkrecht zur Sonnenrichtung zeigt gegen die Bewegung
    const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const k = dot(end, out) / dot(out, out);
    expect(dot([end[0] - k * out[0], end[1] - k * out[1], end[2] - k * out[2]], motion)).toBeLessThan(0);
    expect(angle(s.dust[1], out)).toBeLessThan(angle(end, out));
  });
  it('Länge REAL = L · distanceFactor (rel. < 1e-9); Staub kürzer entlang û', () => {
    const l = tailLengthAu(hb.tailAu1, Math.hypot(...p));
    const s = tailSpine(p, v, hb, REAL);
    expect(Math.abs(s.ionLength / (l * REAL.distanceFactor) - 1)).toBeLessThan(1e-9);
    expect(s.dustLength).toBeLessThan(s.ionLength);
    expect(s.dustLength).toBeGreaterThan(l * DUST_LENGTH_RATIO * REAL.distanceFactor);
  });
  it.each([COMPRESSED, REAL])('alle Kometen im Perihel: Staubsehne kürzer als der Ionenschweif', (cfg) => {
    for (const c of comets) {
      const s = tailSpine([c.q, 0, 0], [0, 1, 0], c, cfg);
      expect(s.dustLength, c.id).toBeLessThan(s.ionLength);
    }
  });
  it('komprimiert kürzer als real', () => {
    expect(tailSpine(p, v, hb, COMPRESSED).ionLength).toBeLessThan(tailSpine(p, v, hb, REAL).ionLength);
  });
  it.each([COMPRESSED, REAL])('Koma größer als der Kern, auch bei schwachem Kometen', (cfg) => {
    for (const c of [hb, { tailAu1: 0.005, radiusKm: 2 }]) {
      expect(tailSpine(p, v, c, cfg).comaRadius).toBeGreaterThanOrEqual(COMA_MIN_NUCLEI * sceneRadius(c.radiusKm, cfg));
    }
  });
  it('r = 5,1 AU → unsichtbar; 4 AU → blass', () => {
    expect(tailSpine([5.1, 0, 0], v, hb, COMPRESSED).visible).toBe(false);
    const far = tailSpine([4, 0, 0], [0, 1, 0], hb, COMPRESSED);
    expect(far.visible).toBe(true);
    expect(far.opacity).toBeGreaterThan(0);
    expect(far.opacity).toBeLessThan(1);
  });
});

describe('createCometTail', () => {
  const anchor = new THREE.Vector3(1, 2, 3);
  it('aus ab 5 AU und wenn der Komet ausgeblendet ist; sonst am Kern verankert', () => {
    const t = createCometTail();
    t.update(p, v, hb, COMPRESSED, anchor, true);
    expect(t.mesh.visible).toBe(true);
    expect(t.mesh.position.toArray()).toEqual([1, 2, 3]);
    t.update(p, v, hb, COMPRESSED, anchor, false);
    expect(t.mesh.visible).toBe(false);
    t.update([6, 0, 0], v, hb, COMPRESSED, anchor, true);
    expect(t.mesh.visible).toBe(false);
  });
  it('ein Draw-Call für beide Bänder und Koma, ≤ 2 000 Dreiecke, additiv, nicht wählbar', () => {
    const t = createCometTail();
    const m = t.mesh.material as THREE.ShaderMaterial;
    const triangles = t.mesh.geometry.getIndex()!.count / 3;
    expect(triangles).toBe(2 * (ION_SEGMENTS + DUST_SEGMENTS) + 2);
    expect(triangles).toBeLessThanOrEqual(2000);
    expect(t.mesh.geometry.groups).toHaveLength(0);
    expect(m.blending).toBe(THREE.AdditiveBlending);
    expect(m.depthWrite).toBe(false);
    const hits: THREE.Intersection[] = [];
    t.mesh.raycast(new THREE.Raycaster(), hits);
    expect(hits).toHaveLength(0);
  });
  it('Bounding Sphere umschließt alle Achsenpunkte (Frustum-Culling)', () => {
    const t = createCometTail();
    t.update(p, v, hb, REAL, anchor, true);
    const pos = t.mesh.geometry.getAttribute('position');
    const q = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) expect(q.fromBufferAttribute(pos, i).length()).toBeLessThanOrEqual(t.mesh.geometry.boundingSphere!.radius + 1e-6);
  });
  it('Strähnen laufen nur mit dt > 0', () => {
    const t = createCometTail();
    const time = (t.mesh.material as THREE.ShaderMaterial).uniforms.time;
    t.animate(0);
    expect(time.value).toBe(0);
    t.animate(0.5);
    expect(time.value).toBe(0.5);
  });
});
