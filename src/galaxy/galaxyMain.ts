import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Scene,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import '../style.css';
import { R0_KPC, discCorners } from './galaxyFit';
import { systemPageHref } from './galaxyUrl';

/** Galaxiekarte, Stufe Galaxie (ADR 0008, M11.2): 1 Szeneeinheit = 1 kpc, Szene (x, y, z) = (galaktisch x, z, −y), Sonne bei (−R0, 0, 0) */
const container = document.getElementById('app')!;
const scene = new Scene();
scene.background = new Color(0x000000);

const renderer = new WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
container.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.style.position = 'absolute';
labelRenderer.domElement.style.inset = '0';
labelRenderer.domElement.style.pointerEvents = 'none';
container.appendChild(labelRenderer.domElement);

const FOV = 45;
const camera = new PerspectiveCamera(FOV, 1, 0.05, 500);
// Start: schräg über der Scheibe (Neigung 55° zur Senkrechten), Blick auf das GC von der Sonnenseite, Abstand = Fit von 16 kpc Radius
const startDistance = 16 / Math.tan((FOV / 2) * (Math.PI / 180));
const tilt = (55 * Math.PI) / 180;
camera.position.set(-Math.sin(tilt) * startDistance, Math.cos(tilt) * startDistance, 0);
camera.up.set(0, 1, 0);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 1;
controls.maxDistance = 120;
controls.update();

// Scheibe: Bild in der Ebene y = 0, über die gemessene GC-/Sonnen-Einpassung ausgerichtet
const corners = discCorners();
const geometry = new BufferGeometry();
geometry.setAttribute('position', new Float32BufferAttribute(corners.flat(), 3));
geometry.setAttribute('uv', new Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
geometry.setIndex([0, 2, 1, 0, 3, 2]);
const texture = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/milky-way.webp`);
texture.colorSpace = SRGBColorSpace;
texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
const disc = new Mesh(
  geometry,
  new MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }),
);
scene.add(disc);

function addLabel(text: string, pos: Vector3, className = ''): CSS2DObject {
  const div = document.createElement('div');
  div.className = `label galaxy-label ${className}`.trim();
  div.textContent = text;
  const label = new CSS2DObject(div);
  label.position.copy(pos);
  scene.add(label);
  return label;
}

// Galaktisches Zentrum, Sonnenumgebung, Arme in Sonnen-Azimut (Radius vom GC, ADR 0008)
const sun = new Vector3(-R0_KPC, 0, 0);
addLabel('Galaktisches Zentrum', new Vector3(0, 0, 0));
addLabel('Sonnenumgebung', sun.clone().add(new Vector3(0, 0, 1.6)), 'galaxy-label-sun');
const ring = new LineLoop(
  new BufferGeometry().setFromPoints(
    Array.from({ length: 64 }, (_, i) => new Vector3(Math.cos((i / 64) * 2 * Math.PI) * 0.4, 0, Math.sin((i / 64) * 2 * Math.PI) * 0.4)),
  ),
  new LineBasicMaterial({ color: 0xffe08a }),
);
ring.position.copy(sun);
scene.add(ring);
const sunMarker = new Points(
  new BufferGeometry().setFromPoints([sun]),
  new PointsMaterial({ color: 0xffe08a, size: 6, sizeAttenuation: false }),
);
scene.add(sunMarker);
for (const [name, r] of [
  ['Perseus-Arm', 10.2],
  ['Sagittarius-Carina-Arm', 7.1],
  ['Scutum-Centaurus-Arm', 4.9],
] as const) {
  addLabel(name, new Vector3(-r, 0, 0));
}
addLabel('Orion-Arm (lokal)', sun.clone().add(new Vector3(0, 0, -1.6)));

// Rückweg zum Sonnensystem: nur `quality` übernehmen
(document.getElementById('galaxy-back') as HTMLAnchorElement).href = systemPageHref(window.location.search, null);

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  labelRenderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
});
