// Prüft die gebauten Modelle aus scripts/build-models.mjs (ADR 0009, M12.1) anhand der GLB-Header.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const DIR = 'public/models';
// Dreiecke der NASA-Quellen (ADR 0009); der entfernte Hilfswürfel zählt 12 davon.
const SOURCE_TRIANGLES: Record<string, number> = {
  voyager: 20390,
  pioneer: 8189,
  'new-horizons': 8280,
  cassini: 26020,
  juno: 19496,
};
const FILES = Object.keys(SOURCE_TRIANGLES);
// Satelliten (ADR 0011, M14.7): auf ≤ 60 000 Dreiecke reduziert.
const SATELLITE_FILES = ['jwst', 'hubble', 'iss', 'chandra', 'tess'];
const ALL_FILES = [...FILES, ...SATELLITE_FILES];

interface Gltf {
  extensionsUsed: string[];
  nodes: { name?: string; mesh?: number }[];
  meshes: { primitives: { indices: number }[] }[];
  accessors: { count: number }[];
  materials: { name?: string; pbrMetallicRoughness?: { metallicFactor?: number; roughnessFactor?: number } }[];
  animations?: unknown[];
  buffers: { uri?: string }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number }[];
  images?: { uri?: string; mimeType: string; bufferView: number }[];
}

function readGlb(file: string) {
  const data = readFileSync(`${DIR}/${file}.glb`);
  expect(data.toString('latin1', 0, 4)).toBe('glTF');
  const jsonLength = data.readUInt32LE(12);
  const json = JSON.parse(data.toString('utf8', 20, 20 + jsonLength)) as Gltf;
  return { size: data.length, json, bin: data.subarray(20 + jsonLength + 8) };
}

/** Kantenlängen aus dem WebP-Header (VP8, VP8L oder VP8X). */
function webpSize(image: Buffer): [number, number] {
  expect(image.toString('latin1', 8, 12)).toBe('WEBP');
  const chunk = image.toString('latin1', 12, 16);
  if (chunk === 'VP8 ') return [image.readUInt16LE(26) & 0x3fff, image.readUInt16LE(28) & 0x3fff];
  if (chunk === 'VP8L') {
    const bits = image.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  expect(chunk).toBe('VP8X');
  return [image.readUIntLE(24, 3) + 1, image.readUIntLE(27, 3) + 1];
}

describe('Raumsonden-Modelle', () => {
  it('genau die zehn Dateien, je ≤ 700 KB, Sonden ≤ 2,5 MB, zusammen ≤ 4,5 MB', () => {
    expect(readdirSync(DIR).sort()).toEqual(ALL_FILES.map((f) => `${f}.glb`).sort());
    const size = (f: string) => readGlb(f).size;
    for (const f of ALL_FILES) expect(size(f)).toBeLessThanOrEqual(700_000);
    expect(FILES.map(size).reduce((a, b) => a + b)).toBeLessThanOrEqual(2_500_000);
    expect(ALL_FILES.map(size).reduce((a, b) => a + b)).toBeLessThanOrEqual(4_500_000);
  });

  const triangleCount = (json: Gltf) =>
    json.meshes.flatMap((mesh) => mesh.primitives).reduce((sum, prim) => sum + json.accessors[prim.indices]!.count / 3, 0);

  it.each(SATELLITE_FILES)('%s: ≤ 60 000 Dreiecke, keine Animation', (file) => {
    const { json } = readGlb(file);
    expect(triangleCount(json)).toBeLessThanOrEqual(60_000);
    expect(json.animations).toBeUndefined();
  });

  it.each(FILES)('%s: Dreiecke wie in der Quelle (± 1 %)', (file) => {
    const { json } = readGlb(file);
    expect(Math.abs(triangleCount(json) / SOURCE_TRIANGLES[file]! - 1)).toBeLessThanOrEqual(0.01);
  });

  it.each(ALL_FILES)('%s: Meshopt und WebP ≤ 1024², kein Draco, keine externen Dateien', (file) => {
    const { json, bin } = readGlb(file);
    expect(json.extensionsUsed).toContain('EXT_meshopt_compression');
    if (json.images?.length) expect(json.extensionsUsed).toContain('EXT_texture_webp');
    expect(json.extensionsUsed).not.toContain('KHR_draco_mesh_compression');
    for (const buffer of json.buffers) expect(buffer.uri).toBeUndefined();
    for (const image of json.images ?? []) {
      expect(image.uri).toBeUndefined();
      expect(image.mimeType).toBe('image/webp');
      const view = json.bufferViews[image.bufferView]!;
      expect(view.buffer).toBe(0);
      const start = view.byteOffset ?? 0;
      for (const side of webpSize(bin.subarray(start, start + view.byteLength))) expect(side).toBeLessThanOrEqual(1024);
    }
  });

  it.each(ALL_FILES)('%s: Materialgrenzen, ohne Hilfswürfel', (file) => {
    const { json } = readGlb(file);
    for (const material of json.materials) {
      expect(material.name).not.toMatch(/^(clear|transparent)$/);
      // Fehlende Faktoren bedeuten in glTF 1.
      expect(material.pbrMetallicRoughness?.metallicFactor ?? 1).toBeLessThanOrEqual(0.3);
      expect(material.pbrMetallicRoughness?.roughnessFactor ?? 1).toBeGreaterThanOrEqual(0.4);
    }
  });

  it('iss: vier Solarflügel als eigene Knoten', () => {
    const wings = readGlb('iss').json.nodes.filter((node) => node.name?.startsWith('solar_'));
    expect(wings.map((node) => node.name).sort()).toEqual(['solar_0', 'solar_1', 'solar_2', 'solar_3']);
  });

  it.each(ALL_FILES)('%s: Huygens-Knoten nur bei Cassini', (file) => {
    const huygens = readGlb(file).json.nodes.filter((node) => node.name?.startsWith('huygens_'));
    expect(huygens.map((node) => node.name).sort()).toEqual(file === 'cassini' ? ['huygens_foil', 'huygens_strip'] : []);
    for (const node of huygens) expect(node.mesh).toBeDefined();
  });
});
