import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  LineLoop,
  Mesh,
  Object3D,
  MeshBasicMaterial,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Scene,
  SRGBColorSpace,
  Texture,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import '../style.css';
import { DISC_UVS, IMAGE_SIZE, R0_KPC, discCorners, pixelToScene } from './galaxyFit';
import { mulberry32, sampleBar, sampleDisk, type PointCloud } from './galaxyModel';
import { exoSystems } from '../data/exoplanets';
import { galaxySearch, parseGalaxyState, systemPageHref, type GalaxyLevel } from './galaxyUrl';
import { NEAR_RINGS_LY, nearLandmarks, nearMarkers, nearRadiusAt } from './nearScale';
import { landmarks } from '../data/landmarks';
import { declutter, type LabelRect } from '../scene/labelLayout';
import { createScaleTransition, stepTransition, toggleTarget, transitionValue } from '../scaleTransition';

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

// Gruppen je Stufe (ADR 0008): nur eine ist sichtbar; Koordinaten der Sonnenumgebung: Sonne = Ursprung
const galaxyGroup = new Group();
const nearGroup = new Group();
nearGroup.visible = false;
scene.add(galaxyGroup, nearGroup);

// Scheibe: Bild in der Ebene y = 0, über die gemessene GC-/Sonnen-Einpassung ausgerichtet
const corners = discCorners();
const geometry = new BufferGeometry();
geometry.setAttribute('position', new Float32BufferAttribute(corners.flat(), 3));
geometry.setAttribute('uv', new Float32BufferAttribute([...DISC_UVS], 2));
geometry.setIndex([0, 2, 1, 0, 3, 2]);
const discMaterial = new MeshBasicMaterial({ transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
galaxyGroup.add(new Mesh(geometry, discMaterial));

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
  galaxyGroup.add(
    new Points(
      g,
      new PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, blending: AdditiveBlending, depthWrite: false, transparent: true }),
    ),
  );
}
const rng = mulberry32(11);
addPoints(sampleBar(6000, rng));
// Ein Bildladevorgang für Textur und Sampling
const image = new Image();
image.onload = () => {
  const texture = new Texture(image);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  texture.needsUpdate = true;
  discMaterial.map = texture;
  discMaterial.needsUpdate = true;
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE_SIZE;
  canvas.height = SAMPLE_SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  const { data } = ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  const k = IMAGE_SIZE / SAMPLE_SIZE;
  addPoints(sampleDisk(data, SAMPLE_SIZE, SAMPLE_SIZE, 40000, rng, (px, py) => pixelToScene(px * k, py * k)));
};
image.onerror = () => console.error('Galaxie-Bild konnte nicht geladen werden');
image.src = `${import.meta.env.BASE_URL}textures/milky-way.webp`;

function addLabel(parent: Group, text: string, pos: Vector3, className = '', tag: 'div' | 'a' | 'button' = 'div'): CSS2DObject {
  const div = document.createElement(tag);
  div.className = `label galaxy-label ${className}`.trim();
  div.textContent = text;
  const label = new CSS2DObject(div);
  label.position.copy(pos);
  parent.add(label);
  return label;
}

// Galaktisches Zentrum, Sonnenumgebung, Arme in Sonnen-Azimut (Radius vom GC, ADR 0008)
const sun = new Vector3(-R0_KPC, 0, 0);
addLabel(galaxyGroup, 'Galaktisches Zentrum', new Vector3(0, 0, 0));
const sunLabel = addLabel(galaxyGroup, 'Sonnenumgebung', sun.clone().add(new Vector3(0, 0, 1.6)), 'galaxy-label-sun galaxy-label-link', 'button');
const ring = new LineLoop(
  new BufferGeometry().setFromPoints(
    Array.from({ length: 64 }, (_, i) => new Vector3(Math.cos((i / 64) * 2 * Math.PI) * 0.4, 0, Math.sin((i / 64) * 2 * Math.PI) * 0.4)),
  ),
  new LineBasicMaterial({ color: 0xffe08a }),
);
ring.position.copy(sun);
galaxyGroup.add(ring);
const sunMarker = new Points(
  new BufferGeometry().setFromPoints([sun]),
  new PointsMaterial({ color: 0xffe08a, size: 6, sizeAttenuation: false }),
);
galaxyGroup.add(sunMarker);
for (const [name, r] of [
  ['Perseus-Arm', 10.2],
  ['Sagittarius-Carina-Arm', 7.1],
  ['Scutum-Centaurus-Arm', 4.9],
] as const) {
  addLabel(galaxyGroup, name, new Vector3(-r, 0, 0));
}
addLabel(galaxyGroup, 'Orion-Arm (lokal)', sun.clone().add(new Vector3(0, 0, -1.6)));

// Sonnenumgebung (M11.4): Richtung echt, Abstand log (nearScale); Einheiten ≠ kpc
const NEAR_FIT_RADIUS = 36;
const NEAR_COLOR_SUN = 0xffe08a;
const NEAR_COLOR_EXO = 0xffcc66;
const nearMarkerList = nearMarkers(exoSystems, window.location.search);
const state = parseGalaxyState(window.location.search, exoSystems.map((e) => e.id));
interface NearTarget {
  position: Vector3;
  href: string;
  direction: Vector3;
  distanceLy: number;
  objects: Object3D[];
}
const nearTargets = new Map<string, NearTarget>();
// Orientierungspunkte (M11.6): wie die Systeme platziert, aber nicht wählbar
const nearLandmarkTargets: { position: Vector3; direction: Vector3; distanceLy: number; objects: Object3D[] }[] = [];
// Declutter der Marker-Labels: kleiner = wichtiger (Fokus 0, Sonne 1, Systeme 2, Orientierungspunkte 3)
const nearLabels: { object: CSS2DObject; priority: number; offsetY: number; size?: { w: number; h: number } }[] = [];
const nearRings: { loop: LineLoop; label: CSS2DObject; ly: number }[] = [];
// Maßstab log ↔ linear (M11.5): t aus der Transition; `scale=real` startet ohne Animation linear
const scaleTransition = createScaleTransition(2);
const scaleButton = document.getElementById('galaxy-scale') as HTMLButtonElement;
const nearGrey = new LineBasicMaterial({ color: 0x8899aa, transparent: true, opacity: 0.35 });

function addNearMarker(id: string, label: string, direction: Vector3, distanceLy: number, color: number, href: string): void {
  const focused = state.focus === id;
  const point = new Points(new BufferGeometry().setFromPoints([new Vector3()]), new PointsMaterial({ color, size: focused ? 12 : 8, sizeAttenuation: false }));
  nearGroup.add(point);
  const l = addLabel(nearGroup, label, new Vector3(), `galaxy-label-link${focused ? ' galaxy-label-focus' : ''}`, 'a');
  (l.element as HTMLAnchorElement).href = href;
  nearTargets.set(id, { position: new Vector3(), href, direction, distanceLy, objects: [point, l] });
  nearLabels.push({ object: l, priority: focused ? 0 : id === 'sun' ? 1 : 2, offsetY: 0 });
}
addNearMarker('sun', 'Sonnensystem', new Vector3(), 0, NEAR_COLOR_SUN, systemPageHref(window.location.search, null));
for (const m of nearMarkerList) addNearMarker(m.id, m.label, new Vector3(...m.direction), m.distanceLy, NEAR_COLOR_EXO, m.href);

const LANDMARK_LABEL_OFFSET = -14; // = margin-top in .galaxy-label-landmark
for (const m of nearLandmarks(landmarks)) {
  const point = new Points(new BufferGeometry().setFromPoints([new Vector3()]), new PointsMaterial({ color: 0x8899aa, size: 5, sizeAttenuation: false }));
  nearGroup.add(point);
  const l = addLabel(nearGroup, m.label, new Vector3(), 'galaxy-label-landmark');
  nearLandmarkTargets.push({ position: new Vector3(), direction: new Vector3(...m.direction), distanceLy: m.distanceLy, objects: [point, l] });
  nearLabels.push({ object: l, priority: 3, offsetY: LANDMARK_LABEL_OFFSET });
}

for (const ly of NEAR_RINGS_LY) {
  // Einheitskreis, Radius über scale (Ringe liegen in y = 0)
  const loop = new LineLoop(
    new BufferGeometry().setFromPoints(
      Array.from({ length: 96 }, (_, i) => new Vector3(Math.cos((i / 96) * 2 * Math.PI), 0, Math.sin((i / 96) * 2 * Math.PI))),
    ),
    nearGrey,
  );
  nearGroup.add(loop);
  nearRings.push({ loop, label: addLabel(nearGroup, `${ly} Lj`, new Vector3(), 'galaxy-label-ring'), ly });
}

let level: GalaxyLevel = 'galaxy';
let currentFocus: string | null = null;
const NEAR_LIMITS = { min: 2, max: 300 };
/** linear liegen die Nachbarn eng beieinander: Mindestabstand sinkt mit t von 2 auf 0,1 (Near-Plane 0,05) */
const nearMinDistance = (t: number): number => NEAR_LIMITS.min + (0.1 - NEAR_LIMITS.min) * t;
/** Marker, Labels und Ringe auf den Maßstab t setzen */
function applyNearScale(t: number): void {
  const focusTarget = level === 'near' ? nearTargets.get(currentFocus ?? 'sun') : undefined;
  const before = focusTarget?.position.clone();
  for (const tg of [...nearTargets.values(), ...nearLandmarkTargets]) {
    tg.position.copy(tg.direction).multiplyScalar(nearRadiusAt(tg.distanceLy, t));
    for (const o of tg.objects) o.position.copy(tg.position);
  }
  for (const r of nearRings) {
    const radius = nearRadiusAt(r.ly, t);
    r.loop.scale.setScalar(radius);
    r.label.position.set(0, 0, radius);
  }
  if (level === 'near') {
    controls.minDistance = nearMinDistance(t);
    if (focusTarget && before) {
      // Drehpunkt folgt dem Fokus-System
      const delta = focusTarget.position.clone().sub(before);
      controls.target.add(delta);
      camera.position.add(delta);
    }
  }
}
if (state.real) {
  scaleTransition.progress = 1;
  scaleTransition.target = 1;
}
applyNearScale(transitionValue(scaleTransition));
nearGroup.add(new LineSegments(new BufferGeometry().setFromPoints([new Vector3(), new Vector3(NEAR_FIT_RADIUS - 2, 0, 0)]), nearGrey));
addLabel(nearGroup, '→ Galaktisches Zentrum', new Vector3(NEAR_FIT_RADIUS - 2, 0, 0), 'galaxy-label-ring');

// Stufenwechsel (Flug 1,2 s + Überblendung 0,6 s; reduced motion: sofort)
const reduceMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FLY_MS = 1200;
const FADE_MS = 300; // = CSS-Transition
const FADE_WAIT_MS = FADE_MS + 50;
const SUN_FLY_DISTANCE = 0.6;
const NEAR_TILT = (35 * Math.PI) / 180;
const GALAXY_LIMITS = { min: 0.5, max: 120 }; // < SUN_FLY_DISTANCE, sonst klemmt OrbitControls den Flug
const galaxyStart = camera.position.clone();
const fade = document.getElementById('galaxy-fade')!;
const levelButton = document.getElementById('galaxy-level') as HTMLButtonElement;
let busy = false;
let flight: { from: Vector3; fromTarget: Vector3; to: Vector3; toTarget: Vector3; t0: number; done: () => void } | null = null;

const nearDistance = NEAR_FIT_RADIUS / Math.tan((FOV / 2) * (Math.PI / 180));
/** Kamera der Sonnenumgebung: Ziel = Fokus oder Sonne, Neigung 35°, Azimut aus `azimuth` */
function nearCamera(focusId: string | null, azimuth: number): { position: Vector3; target: Vector3 } {
  const target = nearTargets.get(focusId ?? 'sun')?.position.clone() ?? new Vector3();
  const position = target.clone().add(new Vector3(Math.sin(NEAR_TILT) * Math.cos(azimuth), Math.cos(NEAR_TILT), Math.sin(NEAR_TILT) * Math.sin(azimuth)).multiplyScalar(nearDistance));
  return { position, target };
}
function azimuthOf(): number {
  return Math.atan2(camera.position.z - controls.target.z, camera.position.x - controls.target.x);
}
function setStage(next: GalaxyLevel, focus: string | null): void {
  level = next;
  currentFocus = next === 'near' ? focus : null;
  galaxyGroup.visible = next === 'galaxy';
  nearGroup.visible = next === 'near';
  const lim = next === 'near' ? NEAR_LIMITS : GALAXY_LIMITS;
  controls.minDistance = next === 'near' ? nearMinDistance(transitionValue(scaleTransition)) : lim.min;
  controls.maxDistance = lim.max;
  levelButton.textContent = next === 'near' ? 'Zur Galaxie' : 'Sonnenumgebung';
  scaleButton.hidden = next !== 'near';
  writeUrl();
}
function writeUrl(): void {
  history.replaceState(null, '', `${window.location.pathname}${galaxySearch({ level, focus: currentFocus, real: state.real }, window.location.search)}`);
}
function updateScaleButton(): void {
  scaleButton.textContent = `Maßstab: ${scaleTransition.target === 1 ? 'linear' : 'log'}`;
}
/** M / Button: nur in der Sonnenumgebung; 2 s, bei reduced motion sofort */
function toggleScale(): void {
  if (level !== 'near') return;
  scaleTransition.durationSeconds = reduceMotion() ? 0 : 2;
  toggleTarget(scaleTransition);
  state.real = scaleTransition.target === 1;
  updateScaleButton();
  writeUrl();
}
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
function fly(to: Vector3, toTarget: Vector3): Promise<void> {
  return new Promise((done) => {
    flight = { from: camera.position.clone(), fromTarget: controls.target.clone(), to, toTarget, t0: performance.now(), done };
  });
}
async function crossfade(change: () => void): Promise<void> {
  fade.style.opacity = '1';
  await wait(FADE_WAIT_MS);
  change();
  fade.style.opacity = '0';
  await wait(FADE_WAIT_MS);
}

async function goNear(focus: string | null = null): Promise<void> {
  if (busy || level === 'near') return;
  busy = true;
  controls.enabled = false;
  const az = azimuthOf();
  const toNear = (): void => {
    const c = nearCamera(focus, az);
    camera.position.copy(c.position);
    controls.target.copy(c.target);
    setStage('near', focus);
  };
  if (reduceMotion()) toNear();
  else {
    const dir = camera.position.clone().sub(controls.target).normalize();
    await fly(sun.clone().add(dir.multiplyScalar(SUN_FLY_DISTANCE)), sun.clone());
    await crossfade(toNear);
  }
  controls.enabled = true;
  busy = false;
}
async function goGalaxy(): Promise<void> {
  if (busy || level === 'galaxy') return;
  busy = true;
  controls.enabled = false;
  const dir = camera.position.clone().sub(controls.target).normalize();
  const toGalaxy = (): void => {
    setStage('galaxy', null);
    camera.position.copy(sun).add(dir.clone().multiplyScalar(SUN_FLY_DISTANCE));
    controls.target.copy(sun);
  };
  if (reduceMotion()) {
    toGalaxy();
    camera.position.copy(galaxyStart);
    controls.target.set(0, 0, 0);
  } else {
    await crossfade(toGalaxy);
    await fly(galaxyStart.clone(), new Vector3());
  }
  controls.enabled = true;
  busy = false;
}

levelButton.addEventListener('click', () => void (level === 'near' ? goGalaxy() : goNear(state.focus)));
sunLabel.element.addEventListener('click', () => void goNear());
scaleButton.addEventListener('click', toggleScale);
updateScaleButton();
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') void goGalaxy();
  else if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) toggleScale();
});

// Marker anklicken (Label-Links tun dasselbe); Ziehen zählt nicht als Klick
let down: { x: number; y: number } | null = null;
renderer.domElement.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
renderer.domElement.addEventListener('click', (e) => {
  if (busy || (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5)) return;
  const rect = renderer.domElement.getBoundingClientRect();
  let best: { d: number; href: string } | null = null;
  const consider = (p: Vector3, href: string | null): void => {
    const v = p.clone().project(camera);
    if (v.z > 1) return;
    const d = Math.hypot(((v.x + 1) / 2) * rect.width + rect.left - e.clientX, ((1 - v.y) / 2) * rect.height + rect.top - e.clientY);
    if (d < 16 && (!best || d < best.d)) best = { d, href: href ?? '' };
  };
  if (level === 'near') for (const t of nearTargets.values()) consider(t.position, t.href);
  else consider(sun, null);
  const hit = best as { d: number; href: string } | null;
  if (!hit) return;
  if (level === 'near') window.location.assign(hit.href);
  else void goNear();
});

// Start je nach URL (ohne Animation)
if (state.level === 'near') {
  const c = nearCamera(state.focus, Math.PI);
  camera.position.copy(c.position);
  controls.target.copy(c.target);
  setStage('near', state.focus);
}
controls.update();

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

// einmal angelegt, je Frame nur überschrieben
const declutterPoint = new Vector3();
const declutterRects: LabelRect[] = [];
/** überlappende Marker-Labels nach Priorität ausblenden (wie im System, ADR 0004) */
function declutterNearLabels(): void {
  if (level !== 'near') return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  nearLabels.forEach((l, i) => {
    const v = declutterPoint.copy(l.object.position).project(camera);
    const el = l.object.element;
    // Größe einmal messen; verborgene Labels (display:none) nicht messen (jeder Zugriff erzwänge ein Layout)
    if (!l.size && el.style.display !== 'none' && el.offsetWidth > 0) l.size = { w: el.offsetWidth, h: el.offsetHeight };
    const r = (declutterRects[i] ??= { x: 0, y: 0, w: 0, h: 0, priority: l.priority, visible: false });
    r.x = ((v.x + 1) / 2) * w;
    r.y = ((1 - v.y) / 2) * h + l.offsetY;
    r.w = l.size?.w ?? 0;
    r.h = l.size?.h ?? 0;
    r.visible = v.z < 1;
  });
  declutter(declutterRects).forEach((show, i) => (nearLabels[i].object.element.style.visibility = show ? '' : 'hidden'));
}

let lastFrame = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  if (stepTransition(scaleTransition, (now - lastFrame) / 1000)) applyNearScale(transitionValue(scaleTransition));
  lastFrame = now;
  if (flight) {
    const k = Math.min(1, (performance.now() - flight.t0) / FLY_MS);
    const e = k * k * (3 - 2 * k);
    camera.position.lerpVectors(flight.from, flight.to, e);
    controls.target.lerpVectors(flight.fromTarget, flight.toTarget, e);
    if (k >= 1) {
      const done = flight.done;
      flight = null;
      done();
    }
  }
  controls.update();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
  declutterNearLabels();
});
