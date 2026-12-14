import { Color } from 'three';
import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bodies } from '../data/bodies';
import { COMPRESSED, REAL, sceneExtent, sceneRadius, sceneRingRadius } from '../scale';
import { focusDistance, minZoomDistance } from './cameraMath';
import { createBody, createOrbitLine, createRings, setRingRadii, tintColor, updateOrbitLine } from './createBody';
import type { TextureSource } from './textures';

/** Textur lädt nie – Geometrie ist unabhängig davon */
const noTextures: TextureSource = () => new Promise<THREE.Texture>(() => {});

/** Kleinster und größter Abstand der Ring-Vertices vom Körpermittelpunkt (Ringe liegen in der lokalen XZ-Ebene) */
function ringRadii(mesh: THREE.Mesh): [number, number] {
  const pos = mesh.geometry.attributes.position;
  const r = Array.from({ length: pos.count }, (_, i) => Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i)));
  return [Math.min(...r), Math.max(...r)];
}

const ringed = bodies.filter((b) => b.rings);
const scales = [
  ['komprimiert', COMPRESSED],
  ['real', REAL],
] as const;

describe('createRings', () => {
  it('es gibt mindestens einen Körper mit Ringen', () => {
    expect(ringed.length).toBeGreaterThan(0);
  });

  it.each(scales)('Geometrie × root.scale stimmt mit sceneRingRadius/sceneExtent überein (%s)', (_, cfg) => {
    for (const body of ringed) {
      const rings = body.rings!;
      const [inner, outer] = ringRadii(createRings(rings, body.radiusKm, noTextures, cfg));
      const scale = sceneRadius(body.radiusKm, cfg); // root.scale in main.ts
      // Vertex-Attribute sind float32 → relative Toleranz
      expect(inner * scale / sceneRingRadius(rings.innerKm, body.radiusKm, cfg), body.id).toBeCloseTo(1, 6);
      expect(outer * scale / sceneExtent(body, cfg), body.id).toBeCloseTo(1, 6);
    }
  });

  it('setRingRadii setzt die Radien in-place (Maßstabswechsel) und erhält die Winkel', () => {
    const saturn = ringed.find((b) => b.id === 'saturn')!;
    const mesh = createRings(saturn.rings!, saturn.radiusKm, noTextures, COMPRESSED);
    const pos = mesh.geometry.attributes.position;
    const angle0 = Math.atan2(pos.getZ(5), pos.getX(5));
    setRingRadii(mesh, 1.5, 3);
    const [inner, outer] = ringRadii(mesh);
    expect(inner).toBeCloseTo(1.5, 5);
    expect(outer).toBeCloseTo(3, 5);
    expect(Math.atan2(pos.getZ(5), pos.getX(5))).toBeCloseTo(angle0, 6);
    expect(mesh.geometry.boundingSphere!.radius).toBeCloseTo(3, 5);
  });

  it('liegt in der Äquatorebene der Kugel (lokal y = 0)', () => {
    const pos = createRings(ringed[0].rings!, ringed[0].radiusKm, noTextures).geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) expect(Math.abs(pos.getY(i))).toBeLessThan(1e-12);
  });
});

describe('Fokus vs. Zoomgrenze', () => {
  it.each(scales)('Fokusabstand liegt für jeden Körper über der Zoomgrenze (%s)', (_, cfg) => {
    for (const body of bodies) {
      expect(focusDistance(sceneRadius(body.radiusKm, cfg)), body.id).toBeGreaterThan(minZoomDistance(sceneExtent(body, cfg)));
    }
  });
});

describe('updateOrbitLine', () => {
  const square = (r: number): [number, number, number][] => [
    [r, 0, 0],
    [0, 0, r],
    [-r, 0, 0],
    [0, 0, -r],
  ];

  it('legt beim ersten Aufbau (0 → N Punkte) eine neue Geometrie an', () => {
    const line = createOrbitLine([]);
    const empty = line.geometry;
    updateOrbitLine(line, square(1));
    expect(line.geometry).not.toBe(empty);
    expect(line.geometry.getAttribute('position').count).toBe(4);
  });

  it('aktualisiert bei gleicher Punktzahl den Puffer in-place inkl. Bounding Sphere', () => {
    const line = createOrbitLine(square(1));
    const geometry = line.geometry;
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const version = position.version;
    updateOrbitLine(line, square(5));
    expect(line.geometry).toBe(geometry);
    expect(position.getX(0)).toBe(5);
    expect(position.version).toBeGreaterThan(version);
    expect(geometry.boundingSphere!.radius).toBeCloseTo(5);
  });

  it('Anker: line.position = Anker, Vertex = Punkt − Anker (neu und in-place)', () => {
    const line = createOrbitLine(square(5), [1, 2, 3]);
    expect(line.position.toArray()).toEqual([1, 2, 3]);
    const position = line.geometry.getAttribute('position');
    expect([position.getX(0), position.getY(0), position.getZ(0)]).toEqual([4, -2, -3]);
    const geometry = line.geometry;
    updateOrbitLine(line, square(5), [5, 0, 0]);
    expect(line.geometry).toBe(geometry);
    expect(line.position.toArray()).toEqual([5, 0, 0]);
    expect(position.getX(0)).toBe(0);
  });

  it('legt bei anderer Punktzahl eine neue Geometrie an', () => {
    const line = createOrbitLine(square(1));
    const geometry = line.geometry;
    updateOrbitLine(line, [...square(1), [1, 1, 1]]);
    expect(line.geometry).not.toBe(geometry);
    expect(line.geometry.getAttribute('position').count).toBe(5);
  });
});

describe('createBody deferTexture (ADR 0004)', () => {
  const io = bodies.find((b) => b.id === 'io')!;
  afterEach(() => vi.unstubAllGlobals());
  // Node-Umgebung ohne DOM: createBody legt nur ein Label-div an
  const stubDom = () => vi.stubGlobal('document', { createElement: () => ({ style: {}, dataset: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {} }) });

  it('ohne Option lädt die Textur sofort', () => {
    stubDom();
    const load = vi.fn(noTextures);
    const { loadTexture } = createBody(io, load);
    expect(load).toHaveBeenCalledTimes(1);
    expect(loadTexture).toBeUndefined();
  });

  it('mit deferTexture lädt sie erst über loadTexture, genau einmal', () => {
    stubDom();
    const load = vi.fn(noTextures);
    const { loadTexture } = createBody(io, load, { deferTexture: true });
    expect(load).not.toHaveBeenCalled();
    loadTexture!();
    loadTexture!();
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith(io.texture);
  });
});

describe('tintColor / tintTexture (ADR 0004, M7.2)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const luma = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const hex = (id: string) => bodies.find((b) => b.id === id)!.color;

  it.each(['io', 'titan', 'europa', 'pluto'])('%s: Luma = 1', (id) => {
    expect(luma(tintColor(hex(id)))).toBeCloseTo(1, 6);
  });

  it('erhält den Farbton: Kanalverhältnisse wie die Grundfarbe', () => {
    const base = new Color(hex('io'));
    const t = tintColor(hex('io'));
    expect(t.r / t.g).toBeCloseTo(base.r / base.g, 6);
    expect(t.b / t.g).toBeCloseTo(base.b / base.g, 6);
  });

  it('#9a9a9a → (1, 1, 1)', () => {
    const t = tintColor('#9a9a9a');
    expect([t.r, t.g, t.b].map((v) => +v.toFixed(6))).toEqual([1, 1, 1]);
  });

  it('Schwarz bleibt weiß (kein Division durch 0)', () => {
    const t = tintColor('#000000');
    expect([t.r, t.g, t.b]).toEqual([1, 1, 1]);
  });

  it('Material bekommt nach dem Laden die Tönung, ohne tintTexture Weiß', async () => {
    vi.stubGlobal('document', { createElement: () => ({ style: {}, dataset: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {} }) });
    const tex = {} as THREE.Texture;
    const loaded: TextureSource = () => Promise.resolve(tex);
    const colorOf = async (id: string) => {
      const o = createBody(bodies.find((b) => b.id === id)!, loaded);
      await new Promise((r) => setTimeout(r, 0));
      return (o.sphere.material as THREE.MeshStandardMaterial).color;
    };
    const io = await colorOf('io');
    expect(io.b).toBeLessThan(io.r);
    const triton = await colorOf('triton');
    expect([triton.r, triton.g, triton.b]).toEqual([1, 1, 1]);
  });
});
