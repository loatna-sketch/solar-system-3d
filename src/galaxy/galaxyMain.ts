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
import { DISC_UVS, IMAGE_SIZE, R0_KPC, discCorners, pixelToScene } from './galaxyFit';
import { mulberry32, sampleBar, sampleDisk, type PointCloud } from './galaxyModel';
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
geometry.setAttribute('uv', new Float32BufferAttribute([...DISC_UVS], 2));
geometry.setIndex([0, 2, 1, 0, 3, 2]);
const texture = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/milky-way.webp`);
texture.colorSpace = SRGBColorSpace;
texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
const disc = new Mesh(
  geometry,
  new MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }),
);
scene.add(disc);

// Prozedurale Punkte (M11.3): Scheibe aus der Bildhelligkeit (512²), Bulge/Balken; Modell, keine Messung
const SAMPLE_SIZE = 512;
function addPoints(cloud: PointCloud): void {
  const colors = cloud.colors.slice();
  const c = new Color();
  for (let i = 0; i < colors.length; i += 3) {
    c.setRGB(colors[i], colors[i + 1], colors[i + 2], SRGBColorSpace); // sRGB → linear (Arbeitsfarbraum)
    colors[i] = c.r;
    colors[i + 1] = c.g;
    colors[i + 2] = c.b;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(cloud.positions, 3));
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  scene.add(
    new Points(
      g,
      new PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, blending: AdditiveBlending, depthWrite: false, transparent: true }),
    ),
  );
}
const rng = mulberry32(11);
addPoints(sampleBar(6000, rng));
const sampleImage = new Image();
sampleImage.onload = () => {
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE_SIZE;
  canvas.height = SAMPLE_SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(sampleImage, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  const { data } = ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  const k = IMAGE_SIZE / SAMPLE_SIZE;
  addPoints(sampleDisk(data, SAMPLE_SIZE, SAMPLE_SIZE, 40000, rng, (px, py) => pixelToScene(px * k, py * k)));
};
sampleImage.src = `${import.meta.env.BASE_URL}textures/milky-way.webp`;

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
