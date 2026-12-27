// Himmel von der Erde (ADR 0013, M16.2): eigene Szene und Ebene; wird erst beim ersten Einschalten geladen.
import * as THREE from 'three';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { bodies } from '../data/bodies';
import type { Vec3 } from '../sim/kepler';
import { equatorialToHorizon, horizontalOf, refractionDeg, type Site } from '../sim/sky';
import { heliocentricPositions } from '../sim/system';
import { PHONE_MAX_WIDTH } from '../ui/panels';
import { attachLook, directionOf, startLook, type Look } from './look';
import { loadStars, MILKY_WAY_OPACITY, milkyWayMesh, planetSizePx, starBuffers, type StarCatalog } from './stars';

// Stellschrauben (Look-Card M16.2)
const SKY_COLOR = '#02040a';
const GROUND_COLOR = '#0b0f0c';
const HORIZON_COLOR = '#5a6b5a';

const RADIUS = 100;
/** hinter dem Boden, der die Milchstraße unter dem Horizont verdeckt */
const MILKY_WAY_RADIUS = 1.05 * RADIUS;
const COMPASS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
const SKY_IDS = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];

/** Runde Punkte mit eigener Größe und Deckkraft; unter dem Horizont fallen sie weg */
const STAR_VERTEX = `
attribute vec3 color;
attribute float sizePx;
attribute float opacity;
uniform float pixelRatio;
varying vec3 vColor;
varying float vOpacity;
varying float vSize;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vColor = color;
  vOpacity = opacity;
  vSize = sizePx * pixelRatio;
  gl_PointSize = vSize + 1.0;
  gl_Position = world.y < 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * world;
}`;
const STAR_FRAGMENT = `
varying vec3 vColor;
varying float vOpacity;
varying float vSize;
void main() {
  float r = length(gl_PointCoord - 0.5) * (vSize + 1.0);
  float edge = clamp(0.5 * vSize + 0.5 - r, 0.0, 1.0);
  gl_FragColor = vec4(vColor, vOpacity * edge);
}`;

/** Sterne als Punkte in J2000-Richtungen; Shader ohne Farbraum-Umrechnung, die Farben sind schon sRGB */
function createStars(catalog: StarCatalog): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const buffers = starBuffers(catalog);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(buffers.position.map((c) => c * RADIUS), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(buffers.color, 3));
  geometry.setAttribute('sizePx', new THREE.BufferAttribute(buffers.sizePx, 1));
  geometry.setAttribute('opacity', new THREE.BufferAttribute(buffers.opacity, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { pixelRatio: { value: 1 } },
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.renderOrder = 1;
  points.frustumCulled = false;
  return points;
}

function createMilkyWay(): THREE.Mesh {
  const { position, uv, index } = milkyWayMesh(96, 48);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position.map((c) => c * MILKY_WAY_RADIUS), 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const material = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: MILKY_WAY_OPACITY,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.visible = false; // bis die Textur da ist
  new THREE.TextureLoader()
    .loadAsync(`${import.meta.env.BASE_URL}textures/milky-way-sky.webp`)
    .then((texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = false; // gehört zu `milkyWayMesh`
      material.map = texture;
      material.needsUpdate = true;
      mesh.visible = true;
    })
    .catch((err) => console.warn('Milchstraße nicht geladen', err));
  return mesh;
}

export interface SkyView {
  /** Ebene zeigen, Blick auf den Start */
  show(): void;
  hide(): void;
  /** neuer Standort (Homebase) */
  setSite(site: Site): void;
  update(jd: number): void;
  render(): void;
  resize(width: number, height: number): void;
}

export function createSkyView(renderer: THREE.WebGLRenderer, container: HTMLElement, site: Site): SkyView {
  const layer = document.createElement('div');
  layer.id = 'sky-layer';
  layer.hidden = true;
  container.after(layer);
  const labels = new CSS2DRenderer();
  layer.append(labels.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY_COLOR);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 10 * RADIUS);

  const ground = new THREE.Mesh(
    new THREE.SphereGeometry(RADIUS, 72, 18, 0, 2 * Math.PI, Math.PI / 2, Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: GROUND_COLOR, side: THREE.BackSide }),
  );
  const horizon = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(Array.from({ length: 360 }, (_, az) => new THREE.Vector3(...directionOf(az, 0)).multiplyScalar(RADIUS))),
    // transparent: nach Milchstraße und Sternen gezeichnet, sonst liegen sie über der Linie
    new THREE.LineBasicMaterial({ color: HORIZON_COLOR, depthTest: false, transparent: true }),
  );
  horizon.renderOrder = 2;

  // Sterne und Milchstraße drehen gemeinsam mit derselben Matrix wie die Körper (äquatorial J2000 → Horizont)
  const celestial = new THREE.Group();
  celestial.matrixAutoUpdate = false;
  celestial.add(createMilkyWay());
  let stars: ReturnType<typeof createStars> | undefined;
  loadStars()
    .then((catalog) => celestial.add((stars = createStars(catalog))))
    .catch((err) => console.warn('Sterne nicht geladen', err));
  scene.add(ground, horizon, celestial);

  const marker = (className: string, text: string): CSS2DObject => {
    const element = document.createElement('div');
    element.className = className;
    const label = document.createElement('span');
    label.textContent = text;
    element.append(label);
    const object = new CSS2DObject(element);
    scene.add(object);
    return object;
  };
  COMPASS.forEach((name, i) => marker('sky-compass', name).position.set(...directionOf(i * 45, 0)).multiplyScalar(RADIUS));

  const used = bodies.filter((b) => b.id === 'earth' || SKY_IDS.includes(b.id));
  const markers = SKY_IDS.map((id) => {
    const body = used.find((b) => b.id === id)!;
    const object = marker('sky-body', body.name);
    object.element.style.background = body.color;
    object.element.dataset.id = id;
    return { id, object };
  });
  const positions = new Map<string, Vec3>();

  let look: Look = startLook(site.lat, false);
  attachLook(
    layer,
    () => look,
    (next) => (look = next),
  );

  return {
    show() {
      look = startLook(site.lat, window.innerWidth <= PHONE_MAX_WIDTH && window.innerHeight > window.innerWidth);
      layer.hidden = false;
    },
    hide() {
      layer.hidden = true;
    },
    setSite(next) {
      // Wechsel der Halbkugel: Die Planeten stehen auf der anderen Seite
      if (next.lat < 0 !== site.lat < 0) look = { ...look, azimuthDeg: startLook(next.lat, false).azimuthDeg };
      site = next;
    },
    update(jd) {
      const [a, b, c] = equatorialToHorizon(jd, site);
      celestial.matrix.set(a[0], a[1], a[2], 0, b[0], b[1], b[2], 0, c[0], c[1], c[2], 0, 0, 0, 0, 1);
      celestial.matrixWorldNeedsUpdate = true;
      heliocentricPositions(used, jd, positions);
      const earth = positions.get('earth')!;
      for (const { id, object } of markers) {
        const p = positions.get(id)!;
        const { azimuthDeg, altitudeDeg, distanceAu } = horizontalOf([p[0] - earth[0], p[1] - earth[1], p[2] - earth[2]], jd, site);
        const size = planetSizePx(id, Math.hypot(...p), distanceAu);
        if (size !== undefined) object.element.style.width = object.element.style.height = `${size.toFixed(1)}px`;
        const apparent = altitudeDeg + refractionDeg(altitudeDeg);
        object.visible = apparent >= 0;
        object.position.set(...directionOf(azimuthDeg, apparent)).multiplyScalar(RADIUS);
      }
    },
    render() {
      if (camera.fov !== look.fovDeg) {
        camera.fov = look.fovDeg;
        camera.updateProjectionMatrix();
      }
      camera.lookAt(...directionOf(look.azimuthDeg, look.altitudeDeg));
      if (stars) stars.material.uniforms.pixelRatio.value = renderer.getPixelRatio(); // adaptive Qualität (M7.8)
      renderer.render(scene, camera);
      labels.render(scene, camera);
    },
    resize(width, height) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      labels.setSize(width, height);
    },
  };
}
