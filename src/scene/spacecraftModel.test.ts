import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bodies } from '../data/bodies';
import { COMPRESSED, REAL, sceneRadius, toScene } from '../scale';
import { heliocentricPositions } from '../sim/system';
import { trackCoverage, type PlanetPosition, type SpacecraftTrack } from '../sim/spacecraft';
import { CRAFT_FOCUS_RADIUS_KM, markerScenePosition } from './spacecraft';
import { antennaQuaternion, applySelfGlow, createCraftModels, createModelCache, HUYGENS_SEPARATION_JD, isModelVisible, MODEL_FIT_MIN, MODEL_GLOW, MODEL_SPECS, modelFit, modelScale, type ModelCraft } from './spacecraftModel';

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

const earth = new THREE.Vector3(10, 2, -3);
const jd = 2460000.5;

/** Winkel (rad) zwischen der gedrehten Antennenachse und der Richtung `to`; atan2 bleibt auch nahe 0 genau */
const antennaError = (id: string, q: THREE.Quaternion, to: THREE.Vector3) => {
  const a = new THREE.Vector3(...MODEL_SPECS[id].antenna).applyQuaternion(q);
  return Math.atan2(a.clone().cross(to).length(), a.dot(to));
};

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

describe('Eigenleuchten', () => {
  const mesh = (material: THREE.Material | THREE.Material[]) => new THREE.Mesh(new THREE.BufferGeometry(), material);

  it('mit Textur: emissiveMap = map; ohne Textur: Materialfarbe', () => {
    const map = new THREE.Texture();
    const textured = new THREE.MeshStandardMaterial({ map });
    const plain = new THREE.MeshStandardMaterial({ color: 0xffa814 });
    const second = new THREE.MeshStandardMaterial({ color: 0x808080 });
    const group = new THREE.Group();
    group.add(mesh(textured), mesh([plain, second]));
    applySelfGlow(group);
    expect(textured.emissiveMap).toBe(map);
    expect(textured.emissive.getHex()).toBe(0xffffff);
    expect(plain.emissiveMap).toBeNull();
    expect(plain.emissive.getHex()).toBe(0xffa814);
    expect(second.emissive.getHex()).toBe(0x808080);
    for (const m of [textured, plain, second]) expect(m.emissiveIntensity).toBe(MODEL_GLOW);
    expect(MODEL_GLOW).toBe(0.08);
  });

  it('wirkt auf das geladene Modell', async () => {
    const material = new THREE.MeshStandardMaterial({ color: 0x336699 });
    const models = createCraftModels(() => Promise.resolve(new THREE.Group().add(mesh(material))));
    models.focus(craft('juno'));
    await flush();
    expect(material.emissive.getHex()).toBe(0x336699);
    expect(material.emissiveIntensity).toBe(MODEL_GLOW);
  });
});

describe('createCraftModels', () => {
  const setup = () => {
    const load = vi.fn<(f: string) => Promise<THREE.Object3D>>(() => Promise.resolve(new THREE.Group()));
    return { load, models: createCraftModels(load) };
  };

  it('ohne Fokus kein Ladevorgang', () => {
    const { load, models } = setup();
    models.update(near, R, earth, jd);
    models.focus(null);
    expect(load).not.toHaveBeenCalled();
  });

  it('Modell statt Punkt, Label rückt hoch; fern wieder Marker', async () => {
    const { models } = setup();
    const c = craft('cassini');
    models.focus(c);
    await flush();
    models.update(near, R, earth, jd);
    const model = c.root.children[1];
    expect(model.visible).toBe(true);
    expect(model.scale.x).toBeCloseTo(R / 4, 12);
    expect(markerShown(c)).toBe(false);
    expect(c.root.visible).toBe(true);
    expect(c.label.position.y).toBeCloseTo(0.7 * R, 12);
    models.update(new THREE.Vector3(0, 0, 61 * R), R, earth, jd);
    expect(model.visible).toBe(false);
    expect(markerShown(c)).toBe(true);
    expect(c.label.position.y).toBe(0);
  });

  it('stark verkleinert (k = 0,01): der Punkt bleibt, bis das Modell groß genug ist', async () => {
    const { models } = setup();
    const c = craft('juno');
    models.focus(c);
    await flush();
    models.update(near, R, earth, jd, 0);
    expect(c.root.children[1].visible).toBe(true);
    expect(markerShown(c)).toBe(true);
    models.update(new THREE.Vector3(0, 0, 0.5 * R), R, earth, jd, 0);
    expect(markerShown(c)).toBe(false);
  });

  it('Voyager 1 → 2 lädt nicht neu, Voyager 1 wird wieder Marker', async () => {
    const { load, models } = setup();
    const [v1, v2] = [craft('voyager1'), craft('voyager2')];
    models.focus(v1);
    await flush();
    models.update(near, R, earth, jd);
    models.focus(v2);
    await flush();
    models.update(near, R, earth, jd);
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
    models.update(near, R, earth, jd);
    expect(markerShown(c)).toBe(true);
    expect(c.root.children).toHaveLength(1);
    models.focus(c);
    await flush();
    models.update(near, R, earth, jd);
    expect(load).toHaveBeenCalledTimes(2);
    expect(markerShown(c)).toBe(false);
  });
});

describe('antennaQuaternion', () => {
  const ids = Object.keys(MODEL_SPECS);
  const solve = (id: string, to: THREE.Vector3, out = new THREE.Quaternion()) => antennaQuaternion(MODEL_SPECS[id].antenna, MODEL_SPECS[id].rollRef, to, out);
  const directions = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0], [3, 4, -12], [-5, 0.01, 2], [1e-9, 1, 0]].map((v) => new THREE.Vector3(...(v as [number, number, number])));

  it('Antenne auf toEarth, |q| = 1, ohne NaN (auch parallel zu Ekliptik-Nord)', () => {
    for (const id of ids) {
      for (const to of directions) {
        const q = solve(id, to);
        expect(q.toArray().every(Number.isFinite), id).toBe(true);
        expect(Math.abs(q.length() - 1)).toBeLessThan(1e-12);
        expect(Math.cos(antennaError(id, q, to))).toBeGreaterThan(1 - 1e-9);
      }
    }
  });

  it('Rollreferenz so nah wie möglich an +Y: in der Ebene (toEarth, +Y), nach oben', () => {
    for (const id of ids) {
      const to = new THREE.Vector3(3, 4, -12).normalize();
      const roll = new THREE.Vector3(...MODEL_SPECS[id].rollRef).applyQuaternion(solve(id, to));
      const expected = new THREE.Vector3(0, 1, 0).addScaledVector(to, -to.y).normalize();
      expect(roll.distanceTo(expected), id).toBeLessThan(1e-9);
    }
  });

  it('parallel zu Ekliptik-Nord: Rollreferenz nach +X (Ersatzachse)', () => {
    for (const id of ids) {
      for (const y of [1, -1]) {
        const roll = new THREE.Vector3(...MODEL_SPECS[id].rollRef).applyQuaternion(solve(id, new THREE.Vector3(0, y, 0)));
        expect(roll.distanceTo(new THREE.Vector3(1, 0, 0)), id).toBeLessThan(1e-9);
      }
    }
  });

  it('stetig bei kleiner Drehung der Erdrichtung', () => {
    for (const id of ids) {
      let last = solve(id, new THREE.Vector3(1, 0.3, 0));
      for (let i = 1; i <= 360; i++) {
        const a = (i * Math.PI) / 180;
        const q = solve(id, new THREE.Vector3(Math.cos(a), 0.3, Math.sin(a)));
        expect(q.angleTo(last), `${id} ${i}°`).toBeLessThan(2 * (Math.PI / 180));
        last = q;
      }
    }
  });

  it('Abstand 0: letzte Ausrichtung bleibt', () => {
    const q = solve('cassini', new THREE.Vector3(1, 2, 3));
    const before = q.toArray();
    solve('cassini', new THREE.Vector3(), q);
    expect(q.toArray()).toEqual(before);
  });
});

describe('Ausrichtung im Sonnensystem', () => {
  const planetAt: PlanetPosition = (id, t) => heliocentricPositions(bodies, t).get(id)!;
  it.each([['komprimiert', COMPRESSED], ['real', REAL]] as const)('alle Sonden: Antenne zur angezeigten Erde (%s)', async (_, cfg) => {
    for (const { id } of index.spacecraft) {
      const track = read<SpacecraftTrack>(`${id}.json`);
      const [start, end] = trackCoverage(track);
      const models = createCraftModels(() => Promise.resolve(new THREE.Group()));
      const c = craft(id);
      models.focus(c);
      await flush();
      for (let i = 0; i <= 20; i++) {
        const t = start + ((end - start) * i) / 20;
        const earthPos = new THREE.Vector3(...toScene(planetAt('earth', t), cfg));
        c.root.position.set(...markerScenePosition(track, t, cfg, planetAt, () => undefined)!);
        const r = sceneRadius(CRAFT_FOCUS_RADIUS_KM, cfg);
        models.update(c.root.position.clone().add(new THREE.Vector3(0, 0, 6 * r)), r, earthPos, t);
        const to = earthPos.sub(c.root.position);
        expect(Math.cos(antennaError(id, c.root.children[1].quaternion, to)), `${id} ${t}`).toBeGreaterThan(1 - 1e-9);
      }
    }
  });
});

describe('Huygens', () => {
  it('am 2004-12-24 sichtbar, am 2004-12-26 nicht; übrige Knoten unberührt', async () => {
    const scene = new THREE.Group();
    const nodes = ['huygens_foil', 'huygens_strip', ''].map((name) => Object.assign(new THREE.Object3D(), { name }));
    scene.add(...nodes);
    const models = createCraftModels(() => Promise.resolve(scene));
    models.focus(craft('cassini'));
    await flush();
    const visibleAt = (t: number) => {
      models.update(near, R, earth, t);
      return nodes.map((n) => n.visible);
    };
    expect(visibleAt(HUYGENS_SEPARATION_JD - 1)).toEqual([true, true, true]);
    expect(visibleAt(HUYGENS_SEPARATION_JD + 1)).toEqual([false, false, true]);
    expect(visibleAt(HUYGENS_SEPARATION_JD - 1)).toEqual([true, true, true]);
  });
});
