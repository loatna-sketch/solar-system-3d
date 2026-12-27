// Himmel von der Erde (ADR 0013, M16.2): eigene Szene und Ebene; wird erst beim ersten Einschalten geladen.
import * as THREE from 'three';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { bodies } from '../data/bodies';
import type { Vec3 } from '../sim/kepler';
import { horizontalOf, refractionDeg, type Site } from '../sim/sky';
import { heliocentricPositions } from '../sim/system';
import { PHONE_MAX_WIDTH } from '../ui/panels';
import { attachLook, directionOf, startLook, type Look } from './look';

// Stellschrauben (Look-Card M16.2)
const SKY_COLOR = '#02040a';
const GROUND_COLOR = '#0b0f0c';
const HORIZON_COLOR = '#5a6b5a';

const RADIUS = 100;
const COMPASS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
const SKY_IDS = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];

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
    new THREE.LineBasicMaterial({ color: HORIZON_COLOR, depthTest: false }),
  );
  scene.add(ground, horizon);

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
      heliocentricPositions(used, jd, positions);
      const earth = positions.get('earth')!;
      for (const { id, object } of markers) {
        const p = positions.get(id)!;
        const { azimuthDeg, altitudeDeg } = horizontalOf([p[0] - earth[0], p[1] - earth[1], p[2] - earth[2]], jd, site);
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
