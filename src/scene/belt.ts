import * as THREE from 'three';
import { propagateBelt, type BeltData } from '../sim/belt';
import { sceneDistance, type ScaleConfig } from '../scale';

export const BELT_COLOR = '#8a8378';
const POINT_SIZE_PX = 1.5;
const OPACITY = 0.7;

export interface BeltPoints {
  points: THREE.Points;
  data: BeltData;
  /** Neu rechnen, wenn sich jd (Propagation) oder `scaleStamp` (Abbildung) geändert hat; sonst nichts */
  update(jd: number, cfg: ScaleConfig, scaleStamp: number): void;
}

/** Lädt `data/belt.json` (lazy). Fehlt die Datei, wird `null` geliefert und die App läuft ohne Gürtel weiter. */
export async function loadBelt(): Promise<BeltData | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}data/belt.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as BeltData;
  } catch (err) {
    console.warn('Asteroidengürtel nicht geladen', err);
    return null;
  }
}

export function createBeltPoints(data: BeltData): BeltPoints {
  const au = new Float64Array(3 * data.count);
  const attribute = new THREE.BufferAttribute(new Float32Array(3 * data.count), 3);
  attribute.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', attribute);
  const material = new THREE.PointsMaterial({
    color: BELT_COLOR,
    size: POINT_SIZE_PX,
    sizeAttenuation: false,
    transparent: true,
    opacity: OPACITY,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false; // Bounding Sphere der Nullpuffer wäre falsch; nicht pickbar (kein Raycast-Ziel)
  points.raycast = () => {};

  let jd = NaN;
  let stamp = -1;
  return {
    points,
    data,
    update(newJd, cfg, newStamp) {
      const propagate = newJd !== jd;
      if (!propagate && newStamp === stamp) return;
      if (propagate) propagateBelt(data, newJd, au);
      const out = attribute.array as Float32Array;
      for (let i = 0; i < data.count; i++) {
        // wie toScene (ekliptikal → Szene, Abstand komprimiert), aber ohne Allokation pro Asteroid
        const x = au[3 * i], y = au[3 * i + 1], z = au[3 * i + 2];
        const r = Math.hypot(x, y, z);
        const k = r === 0 ? 0 : sceneDistance(r, cfg) / r;
        out[3 * i] = x * k;
        out[3 * i + 1] = z * k;
        out[3 * i + 2] = -y * k;
      }
      attribute.needsUpdate = true;
      jd = newJd;
      stamp = newStamp;
    },
  };
}
