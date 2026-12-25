import * as THREE from 'three';
import { sceneRadius, toScene, type ScaleConfig } from '../scale';
import {
  comaRadiusAu,
  DUST_BETA,
  DUST_LENGTH_RATIO,
  dustHalfWidth,
  dustTailCurve,
  ionHalfWidth,
  TAIL_MAX_AU,
  tailFade,
  tailLengthAu,
  tailProfile,
} from '../sim/comet';
import type { Vec3 } from '../sim/kepler';

export const ION_SEGMENTS = 32;
export const DUST_SEGMENTS = 48;
/** Koma ist mindestens so viele Kernradien groß */
export const COMA_MIN_NUCLEI = 4;
export const ION_ALPHA = 0.6;
export const DUST_ALPHA = 0.6;
export const COMA_ALPHA = 0.55;
export const ION_COLOR = 0x8fb8ff;
export const DUST_COLOR = 0xfff1d0;

/** Vertexarten im gemeinsamen Mesh */
const ION = 0;
const DUST = 1;
const COMA = 2;

const ION_POINTS = ION_SEGMENTS + 1;
const DUST_POINTS = DUST_SEGMENTS + 1;
/** Je Achsenpunkt zwei Vertices, dazu das Koma-Quad */
const COMA_START = 2 * (ION_POINTS + DUST_POINTS);
const VERTICES = COMA_START + 4;

export interface TailSpine {
  visible: boolean;
  /** Deckkraftfaktor `tailFade(r)` */
  opacity: number;
  /** Achsenpunkte als Versatz vom Kern in Szenen-Einheiten */
  ion: Vec3[];
  dust: Vec3[];
  /** Längen (Sehne Kern → Ende) in Szenen-Einheiten */
  ionLength: number;
  dustLength: number;
  comaRadius: number;
}

// Getrennte Puffer: ein gemeinsamer würde je Schweif gekürzt und neu gefüllt (Allokationen je Frame)
const ionOffsets: Vec3[] = [];
const dustOffsets: Vec3[] = [];
const start: Vec3 = [0, 0, 0];
const sum: Vec3 = [0, 0, 0];

/** Achse toScene(p + Versatz) − toScene(p): damit passen Länge und Krümmung in beiden Maßstäben zur Bahn (ADR 0007) */
function sceneSpine(p: Vec3, v: Vec3, lengthAu: number, beta: number, segments: number, cfg: ScaleConfig, out: Vec3[]): number {
  const offsets = beta === 0 ? ionOffsets : dustOffsets;
  dustTailCurve(p, v, lengthAu, beta, segments, offsets);
  toScene(p, cfg, start);
  for (let i = 0; i <= segments; i++) {
    sum[0] = p[0] + offsets[i][0];
    sum[1] = p[1] + offsets[i][1];
    sum[2] = p[2] + offsets[i][2];
    const q = toScene(sum, cfg, (out[i] ??= [0, 0, 0]));
    q[0] -= start[0];
    q[1] -= start[1];
    q[2] -= start[2];
  }
  out.length = segments + 1;
  return Math.hypot(...out[segments]);
}

/**
 * Lage beider Schweife und der Koma für einen Kometen bei `p` (AU, heliozentrisch) mit Bewegungsrichtung `v`.
 * Ab 5 AU unsichtbar.
 */
export function tailSpine(
  p: Vec3,
  v: Vec3,
  comet: { tailAu1: number; radiusKm: number },
  cfg: ScaleConfig,
  out: TailSpine = { visible: false, opacity: 0, ion: [], dust: [], ionLength: 0, dustLength: 0, comaRadius: 0 },
): TailSpine {
  const r = Math.hypot(p[0], p[1], p[2]);
  const opacity = r >= TAIL_MAX_AU || r === 0 ? 0 : tailFade(r);
  out.opacity = opacity;
  out.visible = opacity > 0;
  if (!out.visible) return out;
  const length = tailLengthAu(comet.tailAu1, r);
  out.ionLength = sceneSpine(p, v, length, 0, ION_SEGMENTS, cfg, out.ion);
  out.dustLength = sceneSpine(p, v, length * DUST_LENGTH_RATIO, DUST_BETA, DUST_SEGMENTS, cfg, out.dust);
  const coma = comaRadiusAu(comet.tailAu1, r) / r;
  const a = toScene(p, cfg, start);
  const b = toScene([p[0] * (1 + coma), p[1] * (1 + coma), p[2] * (1 + coma)], cfg, sum);
  out.comaRadius = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), COMA_MIN_NUCLEI * sceneRadius(comet.radiusKm, cfg));
  return out;
}

/** Statische Attribute: Seite, Lage entlang des Schweifs, Art, Helligkeit; dazu der Index (ein Draw-Call) */
function tailGeometry(): THREE.BufferGeometry {
  const corner = new Float32Array(2 * VERTICES); // x: quer (±1), y: längs (0…1; Koma ±1)
  const kind = new Float32Array(VERTICES);
  const alpha = new Float32Array(VERTICES);
  const index: number[] = [];
  const ribbon = (first: number, points: number, type: number, peak: number) => {
    for (let i = 0; i < points; i++) {
      const t = i / (points - 1);
      for (let side = 0; side < 2; side++) {
        const k = first + 2 * i + side;
        corner.set([side ? 1 : -1, t], 2 * k);
        kind[k] = type;
        alpha[k] = peak * tailProfile(t);
      }
      if (i < points - 1) {
        const k = first + 2 * i;
        index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
      }
    }
  };
  ribbon(0, ION_POINTS, ION, ION_ALPHA);
  ribbon(2 * ION_POINTS, DUST_POINTS, DUST, DUST_ALPHA);
  [-1, -1, 1, -1, -1, 1, 1, 1].forEach((x, i) => (corner[2 * COMA_START + i] = x));
  kind.fill(COMA, COMA_START);
  alpha.fill(COMA_ALPHA, COMA_START);
  index.push(COMA_START, COMA_START + 1, COMA_START + 2, COMA_START + 2, COMA_START + 1, COMA_START + 3);

  const g = new THREE.BufferGeometry();
  const dynamic = (size: number) => new THREE.BufferAttribute(new Float32Array(size * VERTICES), size).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', dynamic(3));
  g.setAttribute('along', dynamic(3));
  g.setAttribute('halfWidth', dynamic(1));
  g.setAttribute('corner', new THREE.BufferAttribute(corner, 2));
  g.setAttribute('kind', new THREE.BufferAttribute(kind, 1));
  g.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  g.setIndex(index);
  g.boundingSphere = new THREE.Sphere();
  return g;
}

/** Bänder werden quer zur Blickrichtung aufgespannt, die Koma als Billboard leicht vor den Kern geschoben */
const VERTEX = `
  attribute vec3 along;
  attribute float halfWidth;
  attribute vec2 corner;
  attribute float kind;
  attribute float alpha;
  uniform float nucleus;
  varying vec2 vCorner;
  varying float vKind;
  varying float vAlpha;
  #include <common>
  #include <logdepthbuf_pars_vertex>
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 eye = normalize(-mv.xyz);
    float facing = 1.0;
    if (kind < 1.5) {
      vec3 side = cross(normalize(mat3(modelViewMatrix) * along), eye);
      float len = length(side);
      side = len > 1e-4 ? side / len : vec3(1.0, 0.0, 0.0);
      mv.xyz += side * corner.x * halfWidth;
      // Fast längs gesehen klappt das Band um (Fächer-Artefakt): dort ausblenden, die Koma bleibt
      facing = smoothstep(0.1, 0.5, len);
    } else {
      mv.xyz += eye * nucleus * 1.1;
      mv.xy += corner * halfWidth;
    }
    vCorner = corner;
    vKind = kind;
    vAlpha = alpha * facing;
    gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
  }`;

/** Weiche Ränder, Strähnen aus Wertrauschen (längs gestreckt), runde Koma */
const FRAGMENT = `
  uniform float opacity;
  uniform float time;
  uniform vec3 ionColor;
  uniform vec3 dustColor;
  varying vec2 vCorner;
  varying float vKind;
  varying float vAlpha;
  #include <logdepthbuf_pars_fragment>
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y);
  }
  void main() {
    #include <logdepthbuf_fragment>
    vec3 color;
    float a = vAlpha * opacity;
    if (vKind > 1.5) {
      float d = length(vCorner);
      float glow = max(0.0, 1.0 - d);
      color = mix(ionColor, dustColor, glow);
      a *= glow * glow * glow;
    } else {
      float x = vCorner.x;
      float t = vCorner.y;
      float edge = max(0.0, 1.0 - x * x);
      float ion = step(vKind, 0.5);
      float streak = noise(vec2(x * mix(4.0, 2.5, ion) + 7.0 * vKind, t * 3.0 - time * 0.15));
      streak = 0.65 * streak + 0.35 * noise(vec2(x * 11.0, t * 7.0 - time * 0.3));
      color = mix(dustColor, ionColor, ion);
      a *= edge * edge * mix(1.0, 0.35 + 1.3 * streak, smoothstep(0.0, 0.2, t));
    }
    gl_FragColor = vec4(color, a);
  }`;

export interface CometTail {
  mesh: THREE.Mesh;
  /**
   * `p`: heliozentrisch (AU), `v`: Bewegungsrichtung; `anchor`: Szenenposition des Kerns;
   * `visible`: Komet selbst sichtbar (nicht ausgeblendet)
   */
  update(p: Vec3, v: Vec3, comet: { tailAu1: number; radiusKm: number }, cfg: ScaleConfig, anchor: THREE.Vector3, visible: boolean): void;
  /** Wabern der Strähnen; `dt` in Sekunden Echtzeit, bei angehaltener Uhr 0 */
  animate(dt: number): void;
}

/** Ionen- und Staubschweif als Bänder plus Koma in einem Mesh: additiv, ohne Tiefenschreiben, nicht wählbar (ADR 0007) */
export function createCometTail(): CometTail {
  const geometry = tailGeometry();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      opacity: { value: 1 },
      time: { value: 0 },
      nucleus: { value: 0 },
      // THREE.Color linearisiert die sRGB-Werte; der OutputPass wandelt zurück
      ionColor: { value: new THREE.Color(ION_COLOR) },
      dustColor: { value: new THREE.Color(DUST_COLOR) },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.visible = false;
  mesh.raycast = () => {}; // nicht wählbar

  const attr = (name: string) => geometry.getAttribute(name) as THREE.BufferAttribute;
  const position = attr('position');
  const along = attr('along');
  const halfWidth = attr('halfWidth');
  let spine: TailSpine | undefined;

  /** Ein Band füllen; liefert die Ausdehnung um den Kern */
  const ribbon = (first: number, points: Vec3[], width: (t: number) => number): number => {
    const n = points.length;
    let extent = 0;
    for (let i = 0; i < n; i++) {
      const q = points[i];
      const a = points[Math.max(0, i - 1)];
      const b = points[Math.min(n - 1, i + 1)];
      const w = width(i / (n - 1));
      for (let k = first + 2 * i; k < first + 2 * i + 2; k++) {
        position.setXYZ(k, q[0], q[1], q[2]);
        along.setXYZ(k, b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        halfWidth.setX(k, w);
      }
      extent = Math.max(extent, Math.hypot(...q) + w);
    }
    return extent;
  };

  return {
    mesh,
    update(p, v, comet, cfg, anchor, visible) {
      mesh.visible = false;
      if (!visible) return;
      spine = tailSpine(p, v, comet, cfg, spine);
      if (!spine.visible) return;
      mesh.visible = true;
      mesh.position.copy(anchor);
      const { ion, dust, ionLength, dustLength, comaRadius } = spine;
      const lengthAu = tailLengthAu(comet.tailAu1, Math.hypot(...p)) * DUST_LENGTH_RATIO;
      // Am Kern ein Viertel der Koma breit, damit die Schweife aus ihr herauswachsen
      const root = 0.25 * comaRadius;
      let extent = ribbon(0, ion, (t) => Math.max(ionLength * ionHalfWidth(t), 0.3 * root));
      extent = Math.max(extent, ribbon(2 * ION_POINTS, dust, (t) => Math.max(dustLength * dustHalfWidth(t, lengthAu), root)));
      for (let k = COMA_START; k < VERTICES; k++) halfWidth.setX(k, comaRadius);
      position.needsUpdate = along.needsUpdate = halfWidth.needsUpdate = true;
      geometry.boundingSphere!.radius = Math.max(extent, 2 * comaRadius);
      material.uniforms.opacity.value = spine.opacity;
      material.uniforms.nucleus.value = sceneRadius(comet.radiusKm, cfg);
    },
    animate(dt) {
      material.uniforms.time.value += dt;
    },
  };
}
