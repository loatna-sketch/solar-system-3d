import * as THREE from 'three';
import { asteroidRadiusKm, propagateBelt, type BeltData } from '../sim/belt';
import { sceneDistance, sceneRadius, type ScaleConfig } from '../scale';

export const BELT_COLOR = '#8a8378';
/** Untergrenze: kleiner als ein Pixel wären die Punkte unsichtbar bzw. flackern */
const MIN_POINT_PX = 1;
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
  // Punktgröße = Szenenradius des Asteroiden (Radius aus H, gleiches Radiusgesetz wie die Körper), perspektivisch, mind. MIN_POINT_PX
  const radiusAttr = new THREE.BufferAttribute(new Float32Array(data.count), 1);
  radiusAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('radius', radiusAttr);
  const radiiKm = data.H.map((h) => asteroidRadiusKm(h));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      color: { value: new THREE.Color(BELT_COLOR) },
      opacity: { value: OPACITY },
      pxPerUnit: { value: 1 },
      minPx: { value: MIN_POINT_PX },
    },
    vertexShader: `
      attribute float radius;
      uniform float pxPerUnit;
      uniform float minPx;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = max(minPx, 2.0 * radius * pxPerUnit / max(-mv.z, 1e-9));
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      uniform vec3 color;
      uniform float opacity;
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        gl_FragColor = vec4(color, opacity);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false; // Bounding Sphere der Nullpuffer wäre falsch; nicht pickbar (kein Raycast-Ziel)
  points.raycast = () => {};
  points.onBeforeRender = (renderer, _scene, camera) => {
    const h = renderer.getDrawingBufferSize(size).y;
    material.uniforms.pxPerUnit.value = h / (2 * Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360));
  };

  const size = new THREE.Vector2();
  let jd = NaN;
  let stamp = -1;
  return {
    points,
    data,
    update(newJd, cfg, newStamp) {
      const propagate = newJd !== jd;
      if (!propagate && newStamp === stamp) return;
      if (newStamp !== stamp) {
        const r = radiusAttr.array as Float32Array;
        for (let i = 0; i < data.count; i++) r[i] = sceneRadius(radiiKm[i], cfg);
        radiusAttr.needsUpdate = true;
      }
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
