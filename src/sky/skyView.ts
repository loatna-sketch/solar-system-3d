// Himmel von der Erde (ADR 0013, M16.2): eigene Szene und Ebene; wird erst beim ersten Einschalten geladen.
import * as THREE from 'three';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { bodies } from '../data/bodies';
import type { Vec3 } from '../sim/kepler';
import { angularDiameterDeg, equatorialToHorizon, horizontalOf, refractionDeg, type Site } from '../sim/sky';
import { heliocentricPositions } from '../sim/system';
import {
  aboveHorizon,
  declutterSkyLabels,
  LINE_COLOR,
  LINE_OPACITY,
  lineSegments,
  loadConstellations,
  skyLabelPriority,
  skyLabelShown,
  type SkyLabelKind,
  type SkyLabelSwitches,
} from './constellations';
import { DSO_SYMBOL_PX, ECLIPTIC_OPACITY, eclipticLabelDirection, eclipticSegments, loadExtras } from './extras';
import { attachLook, directionOf, resetLook, startLook, TURN_MS, turnLook, type Look } from './look';
import { daylightAt, FADE_MAG, skyColorAt, starVisibility, type Daylight } from './daylight';
import { behindDisc, createMoonAndSun, moonAxes, type SkyDisc } from './moonSun';
import {
  equatorialDirection,
  FAINTEST_MAG,
  loadStars,
  MILKY_WAY_OPACITY,
  POLARIS_NAME,
  milkyWayMesh,
  planetSizePx,
  starBuffers,
  starSizePx,
  type StarCatalog,
  visualMagnitude,
} from './stars';
import type { LabelRect } from '../scene/labelLayout';
import { onPointerClick, PICK_RADIUS_COARSE_PX, PICK_RADIUS_PX, pickScreen, type ScreenBody, type ScreenLabel } from '../scene/picking';
import { COMPASS, SKY_IDS, type SkyPosition } from '../ui/skyList';

// Stellschrauben (Look-Card M16.2)
const GROUND_COLOR = '#0b0f0c';
const HORIZON_COLOR = '#5a6b5a';

const RADIUS = 100;
/** vor allen Himmelskörpern (Mond bei 90): Das Himmelslicht liegt wie die Luft davor */
const DOME_RADIUS = 0.8 * RADIUS;
/** hinter dem Boden, der die Milchstraße unter dem Horizont verdeckt */
const MILKY_WAY_RADIUS = 1.05 * RADIUS;

/** Runde Punkte mit eigener Größe und Deckkraft; unter dem Horizont fallen sie weg */
const STAR_VERTEX = `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 color;
attribute float sizePx;
attribute float opacity;
attribute float mag;
uniform float pixelRatio;
uniform float limitMag;
varying vec3 vColor;
varying float vOpacity;
varying float vSize;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vColor = color;
  vOpacity = opacity * clamp((limitMag + ${FADE_MAG.toFixed(1)} - mag) / ${FADE_MAG.toFixed(1)}, 0.0, 1.0); // wie starVisibility
  vSize = sizePx * pixelRatio;
  gl_PointSize = vSize + 1.0;
  gl_Position = world.y < 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * world;
  #include <logdepthbuf_vertex>
}`;
const STAR_FRAGMENT = `
#include <logdepthbuf_pars_fragment>
varying vec3 vColor;
varying float vOpacity;
varying float vSize;
void main() {
  float r = length(gl_PointCoord - 0.5) * (vSize + 1.0);
  float edge = clamp(0.5 * vSize + 0.5 - r, 0.0, 1.0);
  gl_FragColor = vec4(vColor, vOpacity * edge);
  #include <logdepthbuf_fragment>
}`;

/** Sterne als Punkte in J2000-Richtungen; Shader ohne Farbraum-Umrechnung, die Farben sind schon sRGB */
function createStars(catalog: StarCatalog): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const buffers = starBuffers(catalog);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(buffers.position.map((c) => c * RADIUS), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(buffers.color, 3));
  geometry.setAttribute('sizePx', new THREE.BufferAttribute(buffers.sizePx, 1));
  geometry.setAttribute('opacity', new THREE.BufferAttribute(buffers.opacity, 1));
  geometry.setAttribute('mag', new THREE.BufferAttribute(buffers.mag, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { pixelRatio: { value: 1 }, limitMag: { value: 0 } },
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    transparent: true,
    depthWrite: false, // Tiefentest: Der Mond verdeckt die Sterne dahinter
  });
  const points = new THREE.Points(geometry, material);
  points.renderOrder = 1;
  points.frustumCulled = false;
  return points;
}

function createMilkyWay(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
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

/** Sternbildlinien und Ekliptik; unter dem Horizont verworfen (ein Tiefentest reicht nicht: die Sehnen lägen vor dem Boden) */
const LINE_VERTEX = `
#include <common>
#include <logdepthbuf_pars_vertex>
varying float vUp;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vUp = world.y;
  gl_Position = projectionMatrix * viewMatrix * world;
  #include <logdepthbuf_vertex>
}`;
const LINE_FRAGMENT = `
#include <logdepthbuf_pars_fragment>
uniform vec3 color;
uniform float opacity;
varying float vUp;
void main() {
  if (vUp < 0.0) discard;
  gl_FragColor = vec4(color, opacity);
  #include <logdepthbuf_fragment>
}`;

/** `segments`: je zwei Einheitsvektoren (äquatorial) */
function createSkyLines(segments: Float32Array, opacity: number): THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(segments.map((c) => c * RADIUS), 3));
  const material = new THREE.ShaderMaterial({
    // wie bei den Sternen ohne Farbraum-Umrechnung: der sRGB-Wert kommt unverändert an
    uniforms: { color: { value: new THREE.Color().setStyle(LINE_COLOR, THREE.LinearSRGBColorSpace) }, opacity: { value: opacity } },
    vertexShader: LINE_VERTEX,
    fragmentShader: LINE_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(geometry, material);
  lines.renderOrder = 0.5; // über der Milchstraße, unter den Sternen
  lines.frustumCulled = false;
  return lines;
}

/**
 * Himmelskuppel mit Vertexfarben (M16.8). Aufhellend und über Sternen, Sonne und Mond: So hellt sie wie die Atmosphäre alles
 * dahinter auf (die Nachtseite des Mondes hat am Tag die Farbe des Himmels), auf schwarzem Hintergrund bleibt die Farbe exakt.
 */
function createDome(): { mesh: THREE.Mesh; paint(daylight: Daylight): void } {
  const geometry = new THREE.SphereGeometry(DOME_RADIUS, 72, 36, 0, 2 * Math.PI, 0, Math.PI / 2);
  const position = geometry.getAttribute('position');
  const color = new THREE.BufferAttribute(new Float32Array(3 * position.count), 3);
  geometry.setAttribute('color', color);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      transparent: true,
      // „Screen“: wie additiv, aber helle Flächen (Sonne) kippen nicht ins Blaue
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcColorFactor,
      depthWrite: false,
      dithering: true, // sonst Stufen in den dunklen Verläufen
    }),
  );
  mesh.renderOrder = 1.5; // nach den Sternen, vor der Horizontlinie
  const vertex = new THREE.Color();
  // die Farbe hängt nur von der Höhe ab: einmal je Breitenring rechnen
  const columns = geometry.parameters.widthSegments + 1;
  return {
    mesh,
    paint(daylight) {
      for (let row = 0; row < position.count; row += columns) {
        const [r, g, b] = skyColorAt(daylight, Math.asin(Math.min(1, position.getY(row) / DOME_RADIUS)) * (180 / Math.PI));
        vertex.setRGB(r, g, b, THREE.SRGBColorSpace);
        for (let i = row; i < row + columns; i++) color.setXYZ(i, vertex.r, vertex.g, vertex.b);
      }
      color.needsUpdate = true;
    },
  };
}

/** Bedienelemente, unter denen kein Label stehen soll */
const UI_SELECTOR = '#sky-panel, #time-controls, #hud, .panel-toggle';

interface SkyLabel {
  object: CSS2DObject;
  text: HTMLElement;
  kind: SkyLabelKind;
  mag: number;
  /** J2000-Richtung; Körper und Himmelsrichtungen haben keine (ihre Sichtbarkeit steht in `update`) */
  direction?: Vec3;
  size?: { w: number; h: number };
}

export interface SkyView {
  /** Ebene zeigen, Blick auf den Start */
  show(): void;
  hide(): void;
  /** neuer Standort (Homebase) */
  setSite(site: Site): void;
  /** Blick wie beim Einschalten; bricht eine Drehung ab */
  resetLook(): void;
  update(jd: number): void;
  /** scheinbare Lage der neun Körper (Stand des letzten `update`) */
  readonly positions: readonly SkyPosition[];
  /** Beim nächsten `update` zum Körper drehen, wenn er über dem Horizont steht; `false`: er steht jetzt darunter */
  select(id: string): boolean;
  render(): void;
  resize(width: number, height: number): void;
}

export function createSkyView(
  renderer: THREE.WebGLRenderer,
  container: HTMLElement,
  site: Site,
  /** Schalter im Himmels-Panel, je Frame gelesen: so kann die Ansicht nicht davon abweichen; `atmosphere` = Tageslicht */
  switches: () => SkyLabelSwitches & { atmosphere: boolean },
  /** Tipp auf einen Körper am Himmel */
  onTap: (id: string) => void,
): SkyView {
  const layer = document.createElement('div');
  layer.id = 'sky-layer';
  layer.hidden = true;
  container.after(layer);
  const labels = new CSS2DRenderer();
  layer.append(labels.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000); // die Farbe kommt aus der Kuppel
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
  const milkyWay = createMilkyWay();
  celestial.add(milkyWay);
  const dome = createDome();
  scene.add(ground, horizon, celestial, dome.mesh);
  let sunAltitudeDeg = 0; // ab dem ersten `update`
  let painted: number | undefined;
  let daylight = daylightAt(sunAltitudeDeg);

  renderer.localClippingEnabled = true; // Sonne und Mond enden am Horizont; andere Materialien haben keine Schnittebene
  const moonBody = bodies.find((b) => b.id === 'moon')!;
  const moonAndSun = createMoonAndSun(moonBody.color);
  scene.add(...moonAndSun.objects);
  new THREE.TextureLoader()
    .loadAsync(`${import.meta.env.BASE_URL}textures/${moonBody.texture}`)
    .then((texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      moonAndSun.setMoonMap(texture);
    })
    .catch((err) => console.warn('Mondtextur nicht geladen', err));

  const skyLabels: SkyLabel[] = [];
  const marker = (kind: SkyLabelKind, text: string, parent: THREE.Object3D = scene, mag = 0): SkyLabel => {
    const element = document.createElement('div');
    element.className = `sky-${kind}`;
    const span = document.createElement('span');
    span.textContent = text;
    element.append(span);
    const object = new CSS2DObject(element);
    parent.add(object);
    const label: SkyLabel = { object, text: span, kind, mag };
    skyLabels.push(label);
    return label;
  };
  /** Label an einer festen J2000-Richtung; dreht mit den Sternen */
  const celestialLabel = (kind: SkyLabelKind, text: string, raDeg: number, decDeg: number, mag = 0): SkyLabel => {
    const label = marker(kind, text, celestial, mag);
    label.direction = equatorialDirection(raDeg, decDeg);
    label.object.position.set(...label.direction).multiplyScalar(RADIUS);
    label.object.visible = false; // bis `render`
    return label;
  };
  COMPASS.forEach((name, i) => marker('compass', name).object.position.set(...directionOf(i * 45, 0)).multiplyScalar(RADIUS));

  let stars: ReturnType<typeof createStars> | undefined;
  loadStars()
    .then((catalog) => {
      celestial.add((stars = createStars(catalog)));
      for (const [index, name] of catalog.names) {
        const [ra, dec, mag] = catalog.stars.slice(4 * index, 4 * index + 3);
        const { element } = celestialLabel(name === POLARIS_NAME ? 'polaris' : 'star', name, ra, dec, mag).object;
        element.className = 'sky-star';
        element.style.width = element.style.height = `${starSizePx(mag).toFixed(1)}px`; // das Label steht über dem Punkt
      }
    })
    .catch((err) => console.warn('Sterne nicht geladen', err));

  let lines: ReturnType<typeof createSkyLines> | undefined;
  loadConstellations()
    .then((catalog) => {
      lines = createSkyLines(lineSegments(catalog), LINE_OPACITY);
      celestial.add(lines);
      for (const [ra, dec, name] of catalog.labels) celestialLabel('constellation', name, ra, dec);
    })
    .catch((err) => console.warn('Sternbilder nicht geladen', err));

  const ecliptic = createSkyLines(eclipticSegments(), ECLIPTIC_OPACITY);
  celestial.add(ecliptic);
  const eclipticLabel = celestialLabel('ecliptic', 'Ekliptik', 0, 0);
  loadExtras()
    .then(({ dsos }) => {
      for (const [ra, dec, mag, name] of dsos) {
        const { element } = celestialLabel('dso', name, ra, dec, mag).object;
        element.style.width = element.style.height = `${DSO_SYMBOL_PX}px`;
      }
    })
    .catch((err) => console.warn('Deep-Sky-Objekte nicht geladen', err));

  const used = bodies.filter((b) => b.id === 'earth' || SKY_IDS.includes(b.id));
  const markers = SKY_IDS.map((id) => {
    const body = used.find((b) => b.id === id)!;
    const { object } = marker('body', body.name);
    // Sonne und Mond zeichnet `moonAndSun`; das Element trägt dort nur das Label
    if (id !== 'sun' && id !== 'moon') object.element.style.background = body.color;
    object.element.dataset.id = id;
    return { id, object, above: false, azimuthDeg: 0, altitudeDeg: 0, distanceAu: 0, mag: 0 };
  });
  const positions = new Map<string, Vec3>();
  let current: Record<string, SkyDisc>; // ab dem ersten `update`

  let look: Look = startLook(site.lat, false);
  /** laufende Drehung zu einem Körper; Ziehen und Zoomen brechen sie ab */
  let turn: { from: Look; target: SkyPosition; startMs: number } | null = null; // `target` führt `update` nach
  let selected: string | null = null;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  attachLook(
    layer,
    () => look,
    (next) => {
      turn = null;
      look = next;
    },
  );
  /** Treffer-Rechtecke der sichtbaren Körper-Labels (Stand des letzten Bildes) */
  let bodyLabels: ScreenLabel[] = [];
  const coarsePointer = window.matchMedia('(pointer: coarse)');
  onPointerClick(layer, (e) => {
    const tap = { x: e.clientX, y: e.clientY };
    const onScreen: ScreenBody[] = [];
    let disc: string | null = null; // Sonne und Mond: die ganze Scheibe trifft
    for (const { id, object } of markers) {
      if (!object.visible) continue;
      point.copy(object.position).project(camera);
      if (point.z < -1 || point.z > 1) continue;
      const x = ((point.x + 1) / 2) * size.width;
      const y = ((1 - point.y) / 2) * size.height;
      onScreen.push({ id, x, y });
      if ((id === 'sun' || id === 'moon') && Math.hypot(tap.x - x, tap.y - y) <= parseFloat(object.element.style.width) / 2) disc = id;
    }
    const radius = coarsePointer.matches || e.pointerType === 'touch' ? PICK_RADIUS_COARSE_PX : PICK_RADIUS_PX;
    const id = pickScreen(tap, bodyLabels, () => disc, onScreen, radius);
    if (id) onTap(id);
  });

  let up: Vec3 = [0, 0, 0];
  const size = { width: 1, height: 1 };
  const point = new THREE.Vector3();

  const uiRects = () =>
    [...document.querySelectorAll<HTMLElement>(UI_SELECTOR)].flatMap((element) => {
      const r = element.getBoundingClientRect();
      return r.width > 0 ? [{ x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }] : [];
    });

  /** Nach `labels.render`: Labels, die einander oder die Bedienelemente überlappen, fallen weg (Rang: `skyLabelPriority`) */
  function placeLabels(blocked: ReturnType<typeof uiRects>): void {
    const rects: LabelRect[] = skyLabels.map((label) => {
      const rect = { x: 0, y: 0, w: 0, h: 0, priority: skyLabelPriority(label.kind, label.mag), visible: false };
      if (!label.object.visible) return rect;
      point.setFromMatrixPosition(label.object.matrixWorld).project(camera);
      if (point.z < -1 || point.z > 1 || Math.abs(point.x) > 1.2 || Math.abs(point.y) > 1.2) return rect;
      // einmal je Label messen; CSS2DRenderer hat das Element jetzt eingehängt
      if (!label.size && label.text.offsetWidth > 0) label.size = { w: label.text.offsetWidth, h: label.text.offsetHeight };
      const { w, h } = label.size ?? { w: 8 * (label.text.textContent ?? '').length, h: 15 };
      // Sternbild-Namen stehen auf ihrem Punkt, alle übrigen darüber (style.css)
      const above = label.kind === 'constellation' ? 0 : (parseFloat(label.object.element.style.width) || (label.kind === 'body' ? 6 : 0)) / 2 + 3 + h / 2;
      Object.assign(rect, { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height - above, w, h, visible: true });
      return rect;
    });
    const show = declutterSkyLabels(rects, blocked);
    bodyLabels = skyLabels.flatMap(({ kind, object }, i) => (kind === 'body' && show[i] ? [{ ...rects[i], id: object.element.dataset.id! }] : []));
    skyLabels.forEach(({ text }, i) => {
      const visibility = show[i] ? '' : 'hidden';
      if (text.style.visibility !== visibility) text.style.visibility = visibility;
    });
  }

  const behindDiscs = (direction: Vec3, distanceAu: number, discs: ReturnType<typeof moonAndSun.layout>) =>
    (['sun', 'moon'] as const).some((d) => behindDisc(direction, distanceAu, current[d], discs[d].radiusRad));

  let matrix: ReturnType<typeof equatorialToHorizon>; // ab dem ersten `update`
  /** Umkehrung (transponiert) der Drehung äquatorial → Horizont */
  const toEquatorial = ([x, y, z]: Vec3): Vec3 => [0, 1, 2].map((i) => matrix[0][i] * x + matrix[1][i] * y + matrix[2][i] * z) as Vec3;
  const bodyDirections = () => markers.filter((m) => m.above).map((m) => toEquatorial(point.copy(m.object.position).normalize().toArray()));

  const reset = () => {
    turn = selected = null;
    look = resetLook(site.lat, window.innerWidth, window.innerHeight);
  };

  return {
    resetLook: reset,
    show() {
      reset();
      layer.hidden = false;
    },
    hide() {
      layer.hidden = true;
      turn = selected = null;
    },
    get positions() {
      return markers;
    },
    select(id) {
      selected = id;
      return markers.some((m) => m.id === id && m.above);
    },
    setSite(next) {
      // Wechsel der Halbkugel: Die Planeten stehen auf der anderen Seite
      if (next.lat < 0 !== site.lat < 0) look = { ...look, azimuthDeg: startLook(next.lat, false).azimuthDeg };
      site = next;
    },
    update(jd) {
      matrix = equatorialToHorizon(jd, site);
      const [a, b, c] = matrix;
      celestial.matrix.set(a[0], a[1], a[2], 0, b[0], b[1], b[2], 0, c[0], c[1], c[2], 0, 0, 0, 0, 1);
      celestial.matrixWorldNeedsUpdate = true;
      up = b;
      heliocentricPositions(used, jd, positions);
      const earth = positions.get('earth')!;
      const discs: Record<string, SkyDisc> = {};
      for (const marker of markers) {
        const { id, object } = marker;
        const p = positions.get(id)!;
        const { azimuthDeg, altitudeDeg, distanceAu } = horizontalOf([p[0] - earth[0], p[1] - earth[1], p[2] - earth[2]], jd, site);
        const sizePx = planetSizePx(id, Math.hypot(...p), distanceAu);
        if (sizePx !== undefined) object.element.style.width = object.element.style.height = `${sizePx.toFixed(1)}px`;
        const apparent = altitudeDeg + refractionDeg(altitudeDeg);
        object.visible = marker.above = apparent >= 0;
        marker.azimuthDeg = azimuthDeg;
        marker.altitudeDeg = apparent;
        marker.distanceAu = distanceAu;
        // Uranus und Neptun zählen höchstens wie die schwächsten Sterne: nachts bleiben sie auffindbar (M16.5)
        marker.mag = Math.min(visualMagnitude(id, Math.hypot(...p), distanceAu, Math.hypot(...earth)) ?? 0, FAINTEST_MAG);
        if (id === 'sun') sunAltitudeDeg = altitudeDeg;
        const direction = directionOf(azimuthDeg, apparent);
        object.position.set(...direction).multiplyScalar(RADIUS);
        if (id === 'sun' || id === 'moon') {
          const { radiusKm } = used.find((b) => b.id === id)!;
          discs[id] = { direction, geometric: directionOf(azimuthDeg, altitudeDeg), distanceAu, angularDeg: angularDiameterDeg(radiusKm, distanceAu) };
        }
      }
      current = discs;
      moonAndSun.set(discs.sun, discs.moon, moonAxes(moonBody, jd, site));
      const target = markers.find((m) => m.id === selected);
      selected = null;
      if (target?.above) turn = { from: look, target, startMs: performance.now() };
    },
    render() {
      if (turn) {
        const t = reducedMotion.matches ? 1 : (performance.now() - turn.startMs) / TURN_MS;
        look = turnLook(turn.from, turn.target.azimuthDeg, turn.target.altitudeDeg, t);
        if (t >= 1) turn = null;
      }
      if (camera.fov !== look.fovDeg) {
        camera.fov = look.fovDeg;
        camera.updateProjectionMatrix();
      }
      camera.lookAt(...directionOf(look.azimuthDeg, look.altitudeDeg));
      const discs = moonAndSun.layout(look.fovDeg, size.height);
      // Die Kuppel nur neu färben, wenn sich die Sonne merklich bewegt hat oder der Schalter wechselt
      const on = switches();
      const sunKey = on.atmosphere ? Math.round(Math.min(10, Math.max(-18, sunAltitudeDeg)) * 20) / 20 : -18;
      if (sunKey !== painted) {
        painted = sunKey;
        daylight = daylightAt(sunKey);
        dome.paint(daylight);
      }
      milkyWay.material.opacity = MILKY_WAY_OPACITY * daylight.nightSky;
      milkyWay.material.visible = daylight.nightSky > 0; // `mesh.visible` gehört dem Laden der Textur
      for (const { id, object, above, distanceAu, mag } of markers) {
        if (id === 'sun' || id === 'moon') {
          const { diameterPx, visible } = discs[id];
          object.element.style.width = object.element.style.height = `${diameterPx.toFixed(1)}px`; // Label über der Scheibe
          object.visible = visible;
        } else {
          // Die Punkte liegen als DOM über dem Canvas: hinter Sonne oder Mond ausblenden
          const direction = point.copy(object.position).normalize().toArray();
          const visibility = starVisibility(mag, daylight.limitMag);
          object.element.style.opacity = String(visibility);
          object.visible = above && visibility > 0 && !behindDiscs(direction, distanceAu, discs);
        }
      }
      if (stars) {
        stars.material.uniforms.pixelRatio.value = renderer.getPixelRatio(); // adaptive Qualität (M7.8)
        stars.material.uniforms.limitMag.value = daylight.limitMag;
      }
      if (lines) {
        lines.visible = on.constellations && daylight.nightSky > 0;
        lines.material.uniforms.opacity.value = LINE_OPACITY * daylight.nightSky;
      }
      ecliptic.visible = on.ecliptic && daylight.nightSky > 0;
      ecliptic.material.uniforms.opacity.value = ECLIPTIC_OPACITY * daylight.nightSky;
      const place = ecliptic.visible ? eclipticLabelDirection(toEquatorial(directionOf(look.azimuthDeg, look.altitudeDeg)), up, bodyDirections(), look.fovDeg) : null;
      eclipticLabel.direction = place ?? undefined;
      eclipticLabel.object.visible = false;
      if (place) eclipticLabel.object.position.set(...place).multiplyScalar(RADIUS);
      for (const { object, kind, direction, mag } of skyLabels) {
        if (!direction) continue;
        // Namen von Sternen und Deep-Sky-Objekten verschwinden mit ihrer Helligkeit, die übrigen mit den Linien
        const byMagnitude = kind === 'star' || kind === 'polaris' || kind === 'dso';
        const visibility = byMagnitude ? starVisibility(mag, daylight.limitMag) : daylight.nightSky;
        object.element.style.opacity = String(visibility);
        object.visible = visibility > 0 && skyLabelShown(kind, aboveHorizon(direction, up), on);
        // das Symbol liegt als DOM über dem Canvas: hinter Sonne oder Mond ausblenden
        if (kind === 'dso' && object.visible) {
          object.visible = !behindDiscs(point.set(...direction).applyMatrix4(celestial.matrix).toArray(), Infinity, discs);
        }
      }
      const blocked = uiRects(); // vor `labels.render`, sonst erzwingt das Messen ein Layout je Frame
      renderer.render(scene, camera);
      labels.render(scene, camera);
      placeLabels(blocked);
    },
    resize(width, height) {
      Object.assign(size, { width, height });
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      labels.setSize(width, height);
    },
  };
}
