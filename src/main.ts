import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { bodies as allBodies, type BodyData, type OrbitalElements } from './data/bodies';
import {
  blendScale,
  COMPRESSED,
  REAL,
  overviewRadius as overviewRadiusOf,
  sceneRadius,
  sceneExtent,
  toScene,
  toSceneDirection,
  type ScaleConfig,
} from './scale';
import { CameraController, type FocusTarget } from './scene/cameraController';
import { fitDistance, minZoomDistance } from './scene/cameraMath';
import { createBody, createOrbitLine, updateOrbitLine } from './scene/createBody';
import { isOccluded, type Sphere } from './scene/occlusion';
import { needsReanchor, ORBIT_SEGMENTS, orbitRebuildDays } from './scene/orbitAnchor';
import { attachPicking, onPointerClick } from './scene/picking';
import { createPostProcessing } from './scene/postprocessing';
import { createTextureSource } from './scene/textures';
import { createClock, tick } from './sim/clock';
import { heliocentricPosition, orbitPoints, type Vec3 } from './sim/kepler';
import { displayedMeridianDeg, orientationAtMeridian } from './sim/rotation';
import { dateToJd } from './sim/time';
import { createBodyList } from './ui/bodyList';
import { createScaleTransition, stepTransition, toggleTarget, transitionValue } from './scaleTransition';
import { createScaleToggle } from './ui/scaleToggle';
import { createTimeControls } from './ui/timeControls';

/** Bahnelemente driften langsam; Bahnlinien werden nach so vielen Tagen Abweichung neu berechnet */
const ORBIT_REBUILD_DAYS = 50 * 365.25;
/** Dauer des animierten Maßstabswechsels; bei „reduzierte Bewegung“ sofort */
const SCALE_TRANSITION_SECONDS = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 2;
/** Größter Zoom-Abstand als Vielfaches des Übersichtsabstands */
const MAX_ZOOM_FACTOR = 4;
/**
 * Fest für beide Maßstäbe: Merkur hat real ≈ 1,3e-4 Einheiten Radius, die Kamera darf bis 0,5 R an die Oberfläche.
 * Der logarithmische Tiefenpuffer verkraftet far/near = 1e11.
 */
const CAMERA_NEAR = 1e-7;
const CAMERA_FAR = 1e4;

const container = document.getElementById('app')!;

const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
container.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.style.position = 'absolute';
labelRenderer.domElement.style.inset = '0';
labelRenderer.domElement.style.pointerEvents = 'none'; // Labels selbst sind klickbar (CSS)
container.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, CAMERA_NEAR, CAMERA_FAR);
const postProcessing = createPostProcessing(renderer, scene, camera);
const textures = createTextureSource(renderer);

// Sternenhimmel: Ausrichtung kosmetisch (Koordinatensystem der Karte nicht dokumentiert)
textures('2k_stars_milky_way.jpg')
  .then((texture) => {
    texture.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = texture;
    scene.backgroundIntensity = 0.45;
  })
  .catch((err) => console.warn('Sternenhimmel nicht geladen', err));

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

// Sonne als einzige Lichtquelle; decay 0, damit äußere Planeten im komprimierten Maßstab sichtbar bleiben
scene.add(new THREE.PointLight(0xffffff, 3, 0, 0));
scene.add(new THREE.AmbientLight(0xffffff, 0.06));

const clock = createClock(dateToJd(new Date()), 7);

interface SceneBody {
  data: BodyData;
  root: THREE.Group;
  /** radius/extent werden bei jedem Maßstabswechsel aktualisiert */
  target: FocusTarget;
}
interface OrbitingBody {
  orbit: OrbitalElements;
  /** Real: Neubau nach so vielen Tagen (Elementedrift < 0,1 R, siehe orbitRebuildDays) */
  rebuildDaysReal: number;
  /** Epoche von `au` */
  epochJd: number;
  root: THREE.Group;
  line: THREE.LineLoop;
  /** Bahnpunkte in AU für die Epoche `epochJd` (Maßstab-unabhängig) */
  au: Vec3[];
  /** `au` im aktuellen Maßstab (Szenen-Einheiten, absolut) */
  scenePts: Vec3[];
}
interface SpinningBody {
  body: BodyData;
  sphere: THREE.Mesh;
  /** Zuletzt angezeigter Nullmeridian-Winkel (Grad) */
  meridianDeg: number;
}

let scaleCfg: ScaleConfig = COMPRESSED;
const sceneBodies: SceneBody[] = [];
const orbiting: OrbitingBody[] = [];
const spinning: SpinningBody[] = [];
const pickTargets: THREE.Mesh[] = [];
const focusTargets = new Map<string, FocusTarget>();
const orbitAnchor: Vec3 = [0, 0, 0];
const targetTuple: Vec3 = [0, 0, 0];
let overviewRadius = 0;


// Monde (`parent`) sind bis M6.3 nur Daten, noch nicht in der Szene
const bodies = allBodies.filter((b) => !b.parent);

for (const data of bodies) {
  const { root, sphere, pickables } = createBody(data, textures);
  scene.add(root);
  const target: FocusTarget = { id: data.id, object: root, radius: 0 };
  focusTargets.set(data.id, target);
  sceneBodies.push({ data, root, target });
  spinning.push({ body: data, sphere, meridianDeg: 0 });
  pickTargets.push(...pickables);
  if (data.orbit) {
    const line = createOrbitLine([]);
    scene.add(line);
    orbiting.push({ orbit: data.orbit, rebuildDaysReal: orbitRebuildDays(data.orbit, data.radiusKm), epochJd: 0, root, line, au: [], scenePts: [] });
  }
}

/** Radien, Ausdehnung (Ringe) und Übersichtsradius für den aktuellen Maßstab */
function applyRadii(): void {
  overviewRadius = overviewRadiusOf(bodies, scaleCfg);
  for (const { data, root, target } of sceneBodies) {
    target.radius = sceneRadius(data.radiusKm, scaleCfg);
    target.extent = sceneExtent(data, scaleCfg);
    root.scale.setScalar(target.radius);
  }
}

/** Labels, deren Anker hinter einem anderen Körper liegt, ausblenden (CSS-Labels kennen keinen Tiefenpuffer) */
const labelEntries = [...focusTargets.values()].flatMap((t) => {
  const label = t.object.children.find((c): c is CSS2DObject => c instanceof CSS2DObject);
  // center ist eine Referenz auf root.position → bleibt ohne Kopie aktuell
  // radius als Getter: ändert sich mit dem Maßstab
  const others: Sphere[] = [...focusTargets.values()]
    .filter((o) => o !== t)
    .map((o) => ({
      center: o.object.position,
      get radius() {
        return o.radius;
      },
    }));
  return label ? [{ root: t.object, label, others }] : [];
});
const labelAnchor = new THREE.Vector3();
function updateLabelVisibility(): void {
  for (const { root, label, others } of labelEntries) {
    // Direkt aus Position und Skalierung (matrixWorld wird erst beim Rendern aktualisiert); root rotiert nicht
    labelAnchor.copy(label.position).multiply(root.scale).add(root.position);
    label.visible = !isOccluded(camera.position, labelAnchor, others);
  }
}

function updatePositions(): void {
  for (const { orbit, root } of orbiting) {
    root.position.set(...toScene(heliocentricPosition(orbit, clock.jd), scaleCfg));
  }
}

/** Orientierung nach IAU: lokal X = Nullmeridian, Y = Nordpol, Z = X × Y (passt zur UV-Belegung der SphereGeometry) */
const axisX = new THREE.Vector3();
const axisY = new THREE.Vector3();
const axisZ = new THREE.Vector3();
const basis = new THREE.Matrix4();
function updateOrientations(dtSeconds: number): void {
  const simDaysPerSecond = clock.paused ? 0 : clock.direction * clock.rate;
  for (const s of spinning) {
    const { body, sphere } = s;
    s.meridianDeg = displayedMeridianDeg(body.rotation, clock.jd, simDaysPerSecond, s.meridianDeg, dtSeconds);
    const { meridian, pole } = orientationAtMeridian(body.pole, s.meridianDeg);
    axisX.set(...toSceneDirection(meridian));
    axisY.set(...toSceneDirection(pole));
    axisZ.crossVectors(axisX, axisY);
    sphere.quaternion.setFromRotationMatrix(basis.makeBasis(axisX, axisY, axisZ));
  }
}

/** Bahnpunkte neu berechnen (Epoche geändert) und Linien aufbauen */
function rebuildOrbits(): void {
  for (const o of orbiting) rebuildOrbitPoints(o);
  rebuildOrbitLines();
}

function rebuildOrbitPoints(o: OrbitingBody): void {
  o.epochJd = clock.jd;
  o.au = orbitPoints(o.orbit, clock.jd, ORBIT_SEGMENTS);
  o.scenePts = o.au.map((p) => toScene(p, scaleCfg));
}

/** Maßstab oder Epoche geändert: Szenen-Punkte neu berechnen, dann Linien neu verankern */
function rebuildOrbitLines(): void {
  for (const o of orbiting) o.scenePts = o.au.map((p) => toScene(p, scaleCfg));
  reanchorOrbitLines();
}

/** Anker geändert: Vertices relativ zum Anker nahe der Kamera neu schreiben (M5.3) */
function reanchorOrbitLines(): void {
  controls.target.toArray(orbitAnchor);
  for (const { scenePts, line } of orbiting) updateOrbitLine(line, scenePts, orbitAnchor);
}

/** Bahnlinien mit zu alter Epoche neu bauen (pro Körper: real nach orbitRebuildDays, komprimiert 50 Jahre) */
function rebuildStaleOrbits(): boolean {
  const real = transitionValue(scaleTransition) > 0.5;
  let rebuilt = false;
  for (const o of orbiting) {
    if (Math.abs(clock.jd - o.epochJd) <= (real ? o.rebuildDaysReal : ORBIT_REBUILD_DAYS)) continue;
    rebuildOrbitPoints(o);
    updateOrbitLine(o.line, o.scenePts, orbitAnchor);
    rebuilt = true;
  }
  return rebuilt;
}

applyRadii();
rebuildOrbits();

// --- Kamera & Auswahl -------------------------------------------------------------------------

const cameraController = new CameraController(camera, controls.target, overviewRadius);

const sun = bodies.find((b) => b.type === 'star')!;
const sunTarget = focusTargets.get(sun.id)!;
const bodyList = createBodyList(
  document.getElementById('body-list')!,
  sun,
  bodies.filter((b) => b.type === 'planet'),
  select,
);

function select(id: string | null): void {
  const target = id ? focusTargets.get(id) : undefined;
  if (target) cameraController.focus(target);
  else cameraController.overview();
  bodyList.setActive(target ? target.id : null);
}

attachPicking(renderer.domElement, camera, pickTargets, select);
// Labels: gleiche Klick-Erkennung wie auf dem Canvas, damit ein Drag, der auf einem Label beginnt, nichts auswählt
onPointerClick(labelRenderer.domElement, (e) => {
  const id = (e.target as HTMLElement).dataset?.id;
  if (id) select(id);
});

const timeControlsRoot = document.getElementById('time-controls')!;
const timeControls = createTimeControls(timeControlsRoot, clock, () => {
  rebuildOrbits();
  updatePositions();
});
const scaleTransition = createScaleTransition(SCALE_TRANSITION_SECONDS);
const scaleToggle = createScaleToggle(timeControlsRoot, () => {
  toggleTarget(scaleTransition);
  scaleToggle.setReal(scaleTransition.target === 1); // zeigt das Ziel, auch während des Übergangs
});
scaleToggle.setReal(false);

/**
 * Maßstab auf den aktuellen Überblendwert setzen (pro Frame während des Übergangs).
 * rescale erhält den Bildausschnitt relativ zum Fokus über alle Frames; den Positionssprung gleicht der Follow aus.
 */
function applyScale(): void {
  const focused = cameraController.focused;
  const oldRadius = focused?.radius ?? 1;
  scaleCfg = blendScale(COMPRESSED, REAL, transitionValue(scaleTransition));
  applyRadii();
  rebuildOrbitLines();
  cameraController.rescale(overviewRadius, focused ? focused.radius / oldRadius : 1);
}

function resize(): void {
  const { clientWidth: w, clientHeight: h } = container;
  renderer.setSize(w, h);
  postProcessing.setSize(w, h);
  labelRenderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  cameraController.refitOverview();
}
window.addEventListener('resize', resize);
resize();

updatePositions();
updateOrientations(0);
cameraController.snapToOverview();
bodyList.setActive(null);

// --- Hauptschleife ---------------------------------------------------------------------------

let lastFrameMs: number | undefined;
renderer.setAnimationLoop((timeMs: number) => {
  const dt = lastFrameMs === undefined ? 0 : (timeMs - lastFrameMs) / 1000;
  lastFrameMs = timeMs;

  tick(clock, dt);
  if (stepTransition(scaleTransition, dt)) applyScale();
  else if (rebuildStaleOrbits()) { /* Linien wurden neu verankert */ }
  else if (needsReanchor(orbitAnchor, controls.target.toArray(targetTuple), (cameraController.focused ?? sunTarget).radius)) reanchorOrbitLines();
  updatePositions();
  updateOrientations(dt);

  // Reihenfolge: erst Positionen, dann Kamera mitführen, dann Nutzereingaben (OrbitControls)
  cameraController.update(dt);
  controls.enabled = !cameraController.isFlying;
  const focused = cameraController.focused;
  // Fokus: Ringe einbeziehen; Übersicht: knapp außerhalb der Sonne
  controls.minDistance = minZoomDistance(focused ? (focused.extent ?? focused.radius) : sunTarget.radius);
  controls.maxDistance = MAX_ZOOM_FACTOR * fitDistance(overviewRadius, camera.fov, camera.aspect);
  // Während des Flugs nicht: update() würde auf minDistance klemmen und Rest-Damping anwenden
  if (!cameraController.isFlying) controls.update();
  else camera.lookAt(controls.target);

  timeControls.update();
  updateLabelVisibility();
  postProcessing.render();
  labelRenderer.render(scene, camera);
});
