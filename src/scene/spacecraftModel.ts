// Raumsonden-Modelle (ADR 0009): beim Fokus laden, als Kind des Markers anzeigen (M12.2), zur Erde ausrichten (M12.3), Eigenleuchten (M12.4).
import * as THREE from 'three';

export interface ModelSpec {
  /** `public/models/<file>.glb` */
  file: string;
  /** Antennenachse und Rollreferenz im Modell (nicht parallel zueinander) */
  antenna: readonly [number, number, number];
  rollRef: readonly [number, number, number];
  /** Größter Abstand eines Vertex vom Modellursprung (Modelleinheit ≈ m) */
  reachM: number;
}

const Y = [0, 1, 0] as const;
const Z = [0, 0, 1] as const;
const VOYAGER: ModelSpec = { file: 'voyager', antenna: Y, rollRef: Z, reachM: 15.5 };
const PIONEER: ModelSpec = { file: 'pioneer', antenna: [0, 0, -1], rollRef: Y, reachM: 6.8 };

export const MODEL_SPECS: Readonly<Record<string, ModelSpec>> = {
  voyager1: VOYAGER,
  voyager2: VOYAGER,
  pioneer10: PIONEER,
  pioneer11: PIONEER,
  newhorizons: { file: 'new-horizons', antenna: Y, rollRef: Z, reachM: 1.9 },
  cassini: { file: 'cassini', antenna: Y, rollRef: Z, reachM: 11.2 },
  juno: { file: 'juno', antenna: Y, rollRef: Z, reachM: 11.5 },
};

/** 4 Modelleinheiten (m) entsprechen dem Pseudo-Radius der Sonde */
export const MODEL_REFERENCE_M = 4;
/** Sichtbar, solange die Kamera näher als so viele Pseudo-Radien ist (≈ 26 px bei 720 px Höhe) */
export const MODEL_VISIBLE_RADII = 60;
/** Label-Höhe über dem Marker in Pseudo-Radien (mal k) */
export const MODEL_LABEL_RADII = 0.7;
export const MODEL_FIT_MARGIN = 0.9;
export const MODEL_FIT_MIN = 0.01;
/** Huygens hängt bis zu diesem Zeitpunkt an Cassini (2004-12-25 00:00 UTC) */
export const HUYGENS_SEPARATION_JD = 2453364.5;
/** Eigenleuchten als Anteil der Materialfarbe, damit die Schattenseite erkennbar bleibt (ADR 0009) */
export const MODEL_GLOW = 0.08;
/** Darunter gilt `toEarth` als parallel zu Ekliptik-Nord (|Kreuzprodukt| der Einheitsvektoren) */
const PARALLEL_EPS = 1e-6;

const from = new THREE.Matrix4();
const to = new THREE.Matrix4();
const dir = new THREE.Vector3();
const side = new THREE.Vector3();
const up = new THREE.Vector3();

/** Orthonormalbasis: erste Achse exakt `dir`, zweite so nah wie möglich an `up` (beide werden überschrieben) */
function basis(out: THREE.Matrix4): THREE.Matrix4 {
  dir.normalize();
  up.addScaledVector(dir, -up.dot(dir)).normalize();
  return out.makeBasis(dir, up, side.crossVectors(dir, up));
}

/**
 * Drehung, die `antenna` exakt auf `toEarth` legt und `rollRef` so nah wie möglich an Szene-+Y (Ekliptik-Nord);
 * parallel zu +Y gilt +X als Ersatz. Bei `toEarth` = 0 bleibt `out` unverändert.
 */
export function antennaQuaternion(
  antenna: ModelSpec['antenna'],
  rollRef: ModelSpec['rollRef'],
  toEarth: THREE.Vector3,
  out: THREE.Quaternion,
): THREE.Quaternion {
  if (toEarth.lengthSq() === 0) return out;
  dir.set(...antenna);
  up.set(...rollRef);
  basis(from);
  dir.copy(toEarth).normalize();
  up.set(0, 1, 0);
  if (side.crossVectors(dir, up).length() < PARALLEL_EPS) up.set(1, 0, 0);
  basis(to);
  // erst Modellbasis zurückdrehen (orthonormal: Inverse = Transponierte), dann in die Zielbasis
  return out.setFromRotationMatrix(to.multiply(from.transpose()));
}

/**
 * Verkleinerung k: die Reichweite bleibt unter dem Abstand `h` zur Oberfläche des Begegnungskörpers
 * (Szenen-Einheiten); ohne dargestellte Begegnung 1.
 */
export function modelFit(radius: number, reachM: number, h?: number): number {
  if (h === undefined) return 1;
  const k = (MODEL_FIT_MARGIN * h) / ((reachM / MODEL_REFERENCE_M) * radius);
  return Math.min(1, Math.max(MODEL_FIT_MIN, k));
}

/** Szenen-Einheiten je Modelleinheit bei Verkleinerung `fit` (`modelFit`) */
export function modelScale(radius: number, fit: number): number {
  return (radius / MODEL_REFERENCE_M) * fit;
}

export function isModelVisible(cameraDistance: number, radius: number): boolean {
  return cameraDistance < MODEL_VISIBLE_RADII * radius;
}

/** Eigenleuchten nur am Modell: jedes PBR-Material strahlt `MODEL_GLOW` seiner Farbe bzw. Textur selbst ab */
export function applySelfGlow(model: THREE.Object3D): THREE.Object3D {
  model.traverse((node) => {
    const { material } = node as THREE.Mesh;
    for (const m of material ? [material].flat() : []) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      m.emissiveMap = m.map;
      m.emissive.copy(m.color);
      m.emissiveIntensity = MODEL_GLOW;
    }
  });
  return model;
}

export type ModelLoader = (file: string) => Promise<THREE.Object3D>;

/** Loader und Decoder kommen erst hier per `import()` (eigener Chunk, ADR 0009) */
export async function loadGlbModel(file: string): Promise<THREE.Object3D> {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/libs/meshopt_decoder.module.js'),
  ]);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  return (await loader.loadAsync(`${import.meta.env.BASE_URL}models/${file}.glb`)).scene;
}

/** Je Datei höchstens ein Ladevorgang; ein Fehler liefert `null`, der nächste Aufruf versucht es neu */
export function createModelCache(load: ModelLoader): (file: string) => Promise<THREE.Object3D | null> {
  const cache = new Map<string, Promise<THREE.Object3D | null>>();
  return (file) => {
    let model = cache.get(file);
    if (!model) {
      model = load(file).catch((err: unknown) => {
        console.warn(`Modell ${file} nicht geladen`, err);
        cache.delete(file);
        return null;
      });
      cache.set(file, model);
    }
    return model;
  };
}

/** Teile eines Sondenmarkers (`SpacecraftObject`), an denen das Modell hängt */
export interface ModelCraft {
  id: string;
  root: THREE.Points;
  label: THREE.Object3D;
}

export interface CraftModels {
  /** Fokus gewechselt (oder erneut gewählt); `null` = keine Sonde */
  focus(craft: ModelCraft | null): void;
  /**
   * Pro Frame nach der Kamera: Größe, Sichtbarkeit, Antenne zur angezeigten Erde (Szenenposition `earth`)
   * und Huygens nach `jd`; `h` siehe `modelFit`
   */
  update(cameraPosition: THREE.Vector3, radius: number, earth: THREE.Vector3, jd: number, h?: number): void;
}

export function createCraftModels(load: ModelLoader = loadGlbModel): CraftModels {
  const get = createModelCache(async (file) => applySelfGlow(await load(file)));
  let current: ModelCraft | null = null;
  /** Modell der fokussierten Sonde, sobald geladen und angehängt */
  let model: THREE.Object3D | null = null;
  /** Huygens-Knoten von `model` (nur Cassini) */
  let huygens: THREE.Object3D[] = [];
  const toEarth = new THREE.Vector3();

  const showMarker = (craft: ModelCraft, show: boolean): void => {
    // Nur das Material: `root.visible` würde Label und Modell mit ausblenden
    (craft.root.material as THREE.Material).visible = show;
    if (show) craft.label.position.y = 0;
  };

  return {
    focus(craft) {
      if (current && current !== craft) {
        if (model) current.root.remove(model);
        model = null;
        showMarker(current, true);
      }
      current = craft;
      const spec = craft && MODEL_SPECS[craft.id];
      if (!craft || !spec || model) return;
      void get(spec.file).then((loaded) => {
        if (!loaded || current !== craft) return; // Fokus inzwischen weg: bleibt nur im Cache
        model = loaded;
        model.visible = false; // bis zum nächsten update()
        huygens = [];
        model.traverse((node) => {
          if (node.name.startsWith('huygens_')) huygens.push(node);
        });
        craft.root.add(model);
      });
    },
    update(cameraPosition, radius, earth, jd, h) {
      if (!current || !model) return;
      const { antenna, rollRef, reachM } = MODEL_SPECS[current.id];
      const distance = cameraPosition.distanceTo(current.root.position);
      const fit = modelFit(radius, reachM, h);
      model.visible = isModelVisible(distance, radius);
      // Der Punkt geht erst, wenn auch das verkleinerte Modell groß genug ist (60 R · k), sonst verschwände die Sonde
      showMarker(current, !isModelVisible(distance, radius * fit));
      if (!model.visible) return;
      model.scale.setScalar(modelScale(radius, fit));
      // Marker und Gruppe sind unrotiert: die lokale Drehung ist die Szenendrehung
      antennaQuaternion(antenna, rollRef, toEarth.subVectors(earth, current.root.position), model.quaternion);
      for (const node of huygens) node.visible = jd < HUYGENS_SEPARATION_JD;
      current.label.position.y = MODEL_LABEL_RADII * radius * fit;
    },
  };
}
