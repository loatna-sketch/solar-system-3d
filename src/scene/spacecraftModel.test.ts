import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bodies } from '../data/bodies';
import { COMPRESSED, sceneRadius, toScene } from '../scale';
import { heliocentricPositions } from '../sim/system';
import type { PlanetPosition, SpacecraftTrack } from '../sim/spacecraft';
import { CRAFT_FOCUS_RADIUS_KM, markerScenePosition } from './spacecraft';
import { createCraftModels, createModelCache, isModelVisible, MODEL_FIT_MIN, MODEL_SPECS, modelFit, modelScale, type ModelCraft } from './spacecraftModel';

const DATA = new URL('../../public/data/spacecraft/', import.meta.url);
const read = <T>(name: string): T => JSON.parse(readFileSync(new URL(name, DATA), 'utf8')) as T;
const index = read<{ spacecraft: { id: string; encounters: { body: string; closestJd: number; arrivalJd: number }[] }[] }>('index.json');

const craft = (id: string): ModelCraft => {
  const root = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial());
  const label = new THREE.Object3D();
  root.add(label);
  return { id, root, label };
};
const markerShown = (c: ModelCraft) => (c.root.material as THREE.Material).visible;
const flush = () => new Promise((r) => setTimeout(r));
const R = 0.16;
const near = new THREE.Vector3(0, 0, 6 * R);

afterEach(() => vi.restoreAllMocks());

describe('Modelltabelle', () => {
  it('jede Sonde aus index.json hat einen Eintrag, die Datei existiert', () => {
    expect(index.spacecraft).toHaveLength(7);
    for (const { id } of index.spacecraft) {
      expect(MODEL_SPECS[id], id).toBeDefined();
      expect(existsSync(`public/models/${MODEL_SPECS[id].file}.glb`), id).toBe(true);
    }
  });
});

describe('modelScale', () => {
  it('k = 1 ohne Begegnung: 4 m = Pseudo-Radius', () => {
    expect(modelFit(R, 11.5)).toBe(1);
    expect(modelScale(R, modelFit(R, 11.5))).toBeCloseTo(R / 4, 12);
  });
  it('k bleibt zwischen 0,01 und 1', () => {
    expect(modelFit(R, 11.5, 1e9)).toBe(1);
    expect(modelFit(R, 11.5, -1)).toBe(MODEL_FIT_MIN);
    expect(modelFit(R, 11.5, 0)).toBe(MODEL_FIT_MIN);
  });
  it.each(['arrivalJd', 'closestJd'] as const)('Juno im Perijovium (%s, komprimiert) bleibt über der Jupiter-Oberfläche', (when) => {
    const track = read<SpacecraftTrack>('juno.json');
    const jd = index.spacecraft.find((s) => s.id === 'juno')!.encounters.find((e) => e.body === 'jupiter')![when];
    const planetAt: PlanetPosition = (id, t) => heliocentricPositions(bodies, t).get(id)!;
    const jupiter = toScene(planetAt('jupiter', jd), COMPRESSED);
    const radiusKm = bodies.find((b) => b.id === 'jupiter')!.radiusKm;
    const p = markerScenePosition(track, jd, COMPRESSED, planetAt, () => ({ position: jupiter, radiusKm, detail: true }))!;
    const h = Math.hypot(p[0] - jupiter[0], p[1] - jupiter[1], p[2] - jupiter[2]) - sceneRadius(radiusKm, COMPRESSED);
    const r = sceneRadius(CRAFT_FOCUS_RADIUS_KM, COMPRESSED);
    const { reachM } = MODEL_SPECS.juno;
    const k = modelFit(r, reachM, h);
    expect(h).toBeGreaterThan(0);
    expect(k).toBeLessThan(1);
    expect(k).toBeGreaterThan(MODEL_FIT_MIN);
    expect((reachM / 4) * r * k).toBeLessThan(h);
  });
});

describe('Sichtbarkeit', () => {
  it('bei 59 R sichtbar, bei 61 R nicht', () => {
    expect(isModelVisible(59 * R, R)).toBe(true);
    expect(isModelVisible(61 * R, R)).toBe(false);
  });
});

describe('createModelCache', () => {
  it('lädt je Datei einmal, nach einem Fehler erneut', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const load = vi.fn<(f: string) => Promise<THREE.Object3D>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(new THREE.Group());
    const get = createModelCache(load);
    expect(await get('juno')).toBeNull();
    expect(await get('juno')).not.toBeNull();
    await get('juno');
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe('createCraftModels', () => {
  const setup = () => {
    const load = vi.fn<(f: string) => Promise<THREE.Object3D>>(() => Promise.resolve(new THREE.Group()));
    return { load, models: createCraftModels(load) };
  };

  it('ohne Fokus kein Ladevorgang', () => {
    const { load, models } = setup();
    models.update(near, R);
    models.focus(null);
    expect(load).not.toHaveBeenCalled();
  });

  it('Modell statt Punkt, Label rückt hoch; fern wieder Marker', async () => {
    const { models } = setup();
    const c = craft('cassini');
    models.focus(c);
    await flush();
    models.update(near, R);
    const model = c.root.children[1];
    expect(model.visible).toBe(true);
    expect(model.scale.x).toBeCloseTo(R / 4, 12);
    expect(markerShown(c)).toBe(false);
    expect(c.root.visible).toBe(true);
    expect(c.label.position.y).toBeCloseTo(0.7 * R, 12);
    models.update(new THREE.Vector3(0, 0, 61 * R), R);
    expect(model.visible).toBe(false);
    expect(markerShown(c)).toBe(true);
    expect(c.label.position.y).toBe(0);
  });

  it('stark verkleinert (k = 0,01): der Punkt bleibt, bis das Modell groß genug ist', async () => {
    const { models } = setup();
    const c = craft('juno');
    models.focus(c);
    await flush();
    models.update(near, R, 0);
    expect(c.root.children[1].visible).toBe(true);
    expect(markerShown(c)).toBe(true);
    models.update(new THREE.Vector3(0, 0, 0.5 * R), R, 0);
    expect(markerShown(c)).toBe(false);
  });

  it('Voyager 1 → 2 lädt nicht neu, Voyager 1 wird wieder Marker', async () => {
    const { load, models } = setup();
    const [v1, v2] = [craft('voyager1'), craft('voyager2')];
    models.focus(v1);
    await flush();
    models.update(near, R);
    models.focus(v2);
    await flush();
    models.update(near, R);
    expect(load).toHaveBeenCalledTimes(1);
    expect(v1.root.children).toHaveLength(1);
    expect(markerShown(v1)).toBe(true);
    expect(v1.label.position.y).toBe(0);
    expect(v2.root.children).toHaveLength(2);
    expect(markerShown(v2)).toBe(false);
  });

  it('Fokuswechsel während des Ladens: Modell nur im Cache', async () => {
    const { load, models } = setup();
    const c = craft('juno');
    models.focus(c);
    models.focus(null);
    await flush();
    expect(c.root.children).toHaveLength(1);
    models.focus(c);
    await flush();
    expect(c.root.children).toHaveLength(2);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('erneutes Wählen derselben Sonde hängt kein zweites Modell an', async () => {
    const { load, models } = setup();
    const c = craft('juno');
    models.focus(c);
    models.focus(c);
    await flush();
    models.focus(c);
    await flush();
    expect(c.root.children).toHaveLength(2);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('Fehler: Marker bleibt, der nächste Fokus lädt erneut', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const load = vi.fn<(f: string) => Promise<THREE.Object3D>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(new THREE.Group());
    const models = createCraftModels(load);
    const c = craft('cassini');
    models.focus(c);
    await flush();
    models.update(near, R);
    expect(markerShown(c)).toBe(true);
    expect(c.root.children).toHaveLength(1);
    models.focus(c);
    await flush();
    models.update(near, R);
    expect(load).toHaveBeenCalledTimes(2);
    expect(markerShown(c)).toBe(false);
  });
});
