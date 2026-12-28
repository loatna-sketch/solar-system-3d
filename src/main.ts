import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { bodies as solarBodies, cometToBody, comets, type BodyData, type BodyType, type OrbitalElements } from './data/bodies';
import {
  blendScale,
  systemLambdaOf,
  systemScales,
  overviewRadius as overviewRadiusOf,
  ringRadiusInBodyRadii,
  sceneMoonOffset,
  sceneMoonRadius,
  sceneRadius,
  sceneExtent,
  toScene,
  toSceneDirection,
  type ScaleConfig,
} from './scale';
import { CameraController, type FocusTarget } from './scene/cameraController';
import { fitDistance, minZoomDistance, outwardViewDirection } from './scene/cameraMath';
import { createAsteroidFocus } from './scene/asteroidFocus';
import { createBeltPoints, loadBelt, type BeltPoints } from './scene/belt';
import {
  CRAFT_FOCUS_RADIUS_KM,
  craftFocusSystem,
  createSpacecraftScene,
  displayEncounters,
  encounterJumpJd,
  loadSpacecraft,
  type PlanetFrame,
  type SpacecraftIndexEntry,
  type SpacecraftScene,
} from './scene/spacecraft';
import { createCraftModels } from './scene/spacecraftModel';
import { createReferenceOrbits, createSatelliteScene, loadSatellites, orbitsTooFast, satelliteFocusRadius, type SatelliteScene } from './scene/satellites';
import { orbitPeriodDays, type Satellite } from './sim/satellites';
import { createCometTail, type CometTail } from './scene/cometTail';
import { TAIL_MAX_AU } from './sim/comet';
import { createBody, createOrbitLine, setRingRadii, updateOrbitLine } from './scene/createBody';
import { focusedSystemId, isMoonDetailVisible, moonDetailRadius, moonLineStale, moonOrbitSegments, moonRebuildDays } from './scene/moonSystem';
import { declutter, labelPriority, type LabelRect } from './scene/labelLayout';
import { isOccluded, isOccludedByRing, type RingDisc, type Sphere } from './scene/occlusion';
import { needsReanchor, ORBIT_SEGMENTS, orbitRebuildDays } from './scene/orbitAnchor';
import { PICK_RADIUS_COARSE_PX, PICK_RADIUS_PX, createRaycastPick, onPointerClick, pickScreen, type ScreenBody, type ScreenLabel } from './scene/picking';
import { createPostProcessing } from './scene/postprocessing';
import { adaptQuality, forcedLevel, initialQuality, qualitySettings } from './scene/quality';
import { isLazyTexture, lazyTextureIds } from './scene/lazyTextures';
import { hidesTarget, setFaded } from './scene/occluderFade';
import { createTextureSource } from './scene/textures';
import { createClock, tick } from './sim/clock';
import {
  clampToCoverage,
  earthDistanceAu,
  lightTimeHours,
  spacecraftPosition,
  spacecraftSpeedKmS,
  trackCoverage,
  type PlanetPosition,
  type SpacecraftTrack,
} from './sim/spacecraft';
import { asteroidId, beltPosition, parseAsteroidId } from './sim/belt';
import { heliocentricPosition, orbitPoints, type Vec3 } from './sim/kepler';
import { displayedMeridianDeg, orientationAtMeridian, primeMeridianDeg } from './sim/rotation';
import { heliocentricPositions } from './sim/system';
import { earthDirection, habitableZoneAu, innerPeriodDays, starLuminositySun, toBodyData } from './sim/exoplanet';
import { skyTextureAxes } from './sim/galactic';
import { styleExoBodies } from './scene/exoColors';
import { createHabitableZone, updateHabitableZone } from './scene/habitableZone';
import { createGhostOrbits } from './scene/ghostOrbits';
import { exoSystems } from './data/exoplanets';
import { dateToJd } from './sim/time';
import { createBodyList } from './ui/bodyList';
import { createScaleTransition, stepTransition, toggleTarget, transitionValue } from './scaleTransition';
import { createScaleToggle } from './ui/scaleToggle';
import { createSystemSwitch, systemFromSearch } from './ui/systemSwitch';
import { createInfoPanel, encounterLabel, formatLightYears, satelliteInfo, type CraftInfo } from './ui/infoPanel';
import { createPanels } from './ui/panels';
import { createEventList } from './ui/eventList';
import { createTimeControls } from './ui/timeControls';
import { goHome, initialState } from './ui/home';
import { createHomebaseStore } from './ui/homebase';
import { createSkyMode, createSkyPanel, SKY_EVENT_RATE, type SkySwitches } from './ui/skyPanel';
import type { SkyView } from './sky/skyView';
import { SPEEDS, nearestSpeed, parseShareState, pendingMarkerFocus, shareSearch, shareTFromJd, slowedSpeed, jdFromShareT, type ShareContext, type ShareState } from './ui/shareState';
import { formatHide, isShown, type HiddenGroups } from './visibility';
import { createVisibilityPanel } from './ui/visibilityPanel';
import { isFormControl } from './ui/dom';
import { MASS_LEVELS, VISITOR_ID } from './sim/nbody';
import { SANDBOX_IDS, createSandbox, isSelectableIn, createSandboxControls, massLabel } from './ui/sandbox';
import { createTrails, keplerPeriodDays, type TrailSpec } from './scene/trails';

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
const AMBIENT = 0.06;
/** Im Fokus eines Erdorbiters (M14.5): Die Nachtseite bleibt erkennbar, man sieht, worüber er fliegt */
const AMBIENT_ORBITER = 0.4;

const container = document.getElementById('app')!;

const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
container.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.style.position = 'absolute';
labelRenderer.domElement.style.inset = '0';
labelRenderer.domElement.style.pointerEvents = 'none'; // Labels fangen keine Zeigerereignisse (ADR 0004)
container.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, CAMERA_NEAR, CAMERA_FAR);
const postProcessing = createPostProcessing(renderer, scene, camera);
const textures = createTextureSource(renderer);

// Sternenhimmel: Die Karte ist galaktisch ausgerichtet, Süden oben (ADR 0013, M15.6). Three tastet mit der
// Transponierten von `backgroundRotation` ab, gesetzt wird also die Drehung Bild → Szene.
const [skyX, skyY, skyZ] = skyTextureAxes().map((axis) => new THREE.Vector3(...toSceneDirection(axis)));
scene.backgroundRotation.setFromRotationMatrix(new THREE.Matrix4().makeBasis(skyX, skyY, skyZ));
textures('2k_stars_milky_way.webp')
  .then((texture) => {
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.flipY = false; // gehört zu `skyTextureAxes`, sonst wieder gespiegelt
    scene.background = texture;
    scene.backgroundIntensity = 0.45;
  })
  .catch((err) => console.warn('Sternenhimmel nicht geladen', err));

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

// Sonne als einzige Lichtquelle; decay 0, damit äußere Planeten im komprimierten Maßstab sichtbar bleiben
scene.add(new THREE.PointLight(0xffffff, 3, 0, 0));
const ambient = new THREE.AmbientLight(0xffffff, AMBIENT);
scene.add(ambient);

/** Gewähltes Exosystem (`?system=`, ADR 0006); `null` = Sonnensystem. Ein Wechsel lädt die Seite neu */
const exo = systemFromSearch(window.location.search, exoSystems);
// Kometen (ADR 0007, M10.4) hängen nur im Sonnensystem an der Körperliste
const allBodies: BodyData[] = exo ? styleExoBodies(exo, toBodyData(exo)) : [...solarBodies, ...comets.map(cometToBody)];
/** Maßstabspaar des Systems (Sonnensystem: λ = 1 = COMPRESSED/REAL) */
const scales = systemScales(exo ? systemLambdaOf(allBodies) : 1);
if (exo) document.title = `${exo.name} – Sonnensystem 3D`;

// Startgeschwindigkeit: Exosystem P_innen/20 pro Sekunde (→ nächstes Preset), Sonnensystem „1 Woche/s“
const clock = createClock(dateToJd(new Date()), exo ? innerPeriodDays(exo) / 20 : 7);

// Teilen-Link (ADR 0007): Uhr vor dem ersten Frame setzen; Fokus, Maßstab und Sandbox folgen, sobald die Szene steht
const shareCtx: ShareContext = {
  ids: new Set(allBodies.map((b) => b.id)),
  sandboxIds: SANDBOX_IDS,
  solar: !exo,
  defaultSpeed: nearestSpeed(clock.rate).key,
};
const link = parseShareState(window.location.search, shareCtx);
if (link.t) clock.jd = jdFromShareT(link.t)!;
clock.rate = SPEEDS.find((s) => s.key === link.speed)!.daysPerSecond;
clock.direction = link.direction;
clock.paused = link.paused;
/** Ausgeblendete Objektgruppen (ADR 0010) */
let hidden = link.hide;
/** `hide=`-Wert; nur beim Schalten neu berechnet, die Sets werden nie mutiert */
let hideKey = formatHide(hidden);
/** Sonden-IDs kennt `parseShareState` erst nach dem Laden: ein unbekannter, plausibler Wert bleibt pending, Asteroiden ebenso */
let pendingFocus: string | null = null;
let shareKey = '';
let shareLastTMs = -Infinity;

interface SceneBody {
  data: BodyData;
  root: THREE.Group;
  /** Ringe (Kind der Kugel): Radien folgen dem Maßstab */
  rings?: THREE.Mesh;
  /** Kugel (für das Ausblenden vor der Sonde, M12.5) */
  sphere: THREE.Mesh;
  /** radius/extent werden bei jedem Maßstabswechsel aktualisiert */
  target: FocusTarget;
}
interface MoonBody {
  data: BodyData;
  parent: BodyData;
  parentRoot: THREE.Group;
  root: THREE.Group;
  line: THREE.LineLoop;
  /** Detailstufe: Label und Bahnlinie nur nahe beim Elternkörper (moonSystem.ts) */
  detailRadius: number;
  visible: boolean;
  rebuildDays: number;
  /** Epoche von `au`; -Infinity = noch nie gebaut */
  epochJd: number;
  /** `scaleStamp`, für den `scenePts` berechnet wurden */
  scaleStamp: number;
  segments: number;
  /** Bahnpunkte relativ zum Elternkörper in AU (Maßstab-unabhängig) */
  au: Vec3[];
  /** `au` als Versatz in Szenen-Einheiten (Mondgesetz) */
  scenePts: Vec3[];
}
interface OrbitingBody {
  id: string;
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

let scaleCfg: ScaleConfig = scales.compressed;
const sceneBodies: SceneBody[] = [];
const moons: MoonBody[] = [];
const moonById = new Map<string, MoonBody>();
/** Zählt Maßstabsänderungen: Mondlinien rechnen ihre Szenen-Punkte nur bei Bedarf neu */
let scaleStamp = 0;
/** Asteroidengürtel, sobald `belt.json` geladen ist (lazy, ADR 0003) */
let belt: BeltPoints | null = null;
/** Raumsonden (lazy, ADR 0005), sobald `data/spacecraft/` geladen ist */
let spacecraft: SpacecraftScene | null = null;
/** Satelliten (lazy, ADR 0011), sobald `data/satellites/` geladen ist */
let satellites: SatelliteScene | null = null;
/** GPS-Punkte und GEO-Ring (M14.6): ohne Daten, reine Anzeige */
const referenceOrbits = exo ? null : createReferenceOrbits();
/** Wählbare Raumsonden (M8.3), sobald die Daten geladen sind */
interface CraftRecord {
  entry: SpacecraftIndexEntry;
  track: SpacecraftTrack;
  coverage: [number, number];
  encounters: CraftInfo['encounters'];
}
const crafts = new Map<string, CraftRecord>();
/** Wählbare Satelliten: L2-Teleskope (M14.3), ISS und Hubble (M14.5), Chandra und TESS (M14.8) */
const satelliteRecords = new Map<string, Satellite>();
/** Fokusziele der Marker (Sonden und Satelliten, Pseudo-Radius 1000 km; Erdorbiter siehe `satelliteFocusRadius`) */
const markerTargets = new Map<string, FocusTarget>();
/** Geladene (oder gescheiterte) Datensätze für den Link-Fokus */
const loaded = { crafts: false, satellites: false };
/** 3D-Modell der fokussierten Sonde bzw. des Satelliten (ADR 0009, 0011), lädt erst beim Fokus */
const craftModels = createCraftModels();
/** Elternsystem des Fokus (moonSystem.ts `focusedSystemId`); nur dessen Monde zeigen Label und Bahnlinie */
let focusedSystem: string | null = null;
/** Gewähltes Objekt (Körper-, Sonden- oder Asteroiden-Fokus-ID) */
let focusId: string | null = null;
/** Zusatz aus dem Ereignis-Sprung (Erdmond bei Finsternissen), bis zur nächsten Auswahl */
let eventReveal: readonly string[] = [];
/** Objekte, die trotz ausgeblendeter Gruppe erscheinen (ADR 0010); gesetzt von `applyVisibility` */
let reveal: ReadonlySet<string> = new Set();
const positions = new Map<string, Vec3>();
const moonOffset: Vec3 = [0, 0, 0];
const orbiting: OrbitingBody[] = [];
const spinning: SpinningBody[] = [];
const pickTargets: THREE.Mesh[] = [];
const focusTargets = new Map<string, FocusTarget>();
const orbitAnchor: Vec3 = [0, 0, 0];
const targetTuple: Vec3 = [0, 0, 0];
let overviewRadius = 0;
/** Detailradius je Planet/Zwergplanet für Raumsonden-Begegnungen (Szenen-Einheiten) */
const detailRadii = new Map<string, number>();


// Planeten, Zwergplaneten, Sonne; Monde (`parent`) folgen dem Mondgesetz relativ zum Elternkörper (ADR 0003)
const bodies = allBodies.filter((b) => !b.parent);
if (exo) {
  const hud = document.getElementById('hud');
  const n = bodies.filter((b) => b.type === 'planet').length;
  if (hud) hud.textContent = `Klick/1–${n}: Planet fokussieren · Esc: Übersicht · Pos1: alles zurücksetzen · Ziehen: drehen · Rad: zoomen · M: Maßstab`;
}

/** Habitable Zone (nur Exosysteme, ADR 0006): Ring in der Bezugsebene, folgt dem Maßstab */
const habitable = exo
  ? (() => {
      const { inner, outer } = habitableZoneAu(exo.star.teffK, starLuminositySun(exo.star));
      const mesh = createHabitableZone(inner, outer, scaleCfg);
      scene.add(mesh);
      return { mesh, inner, outer };
    })()
  : null;

/** Größenvergleich (ADR 0006, M9.3): Merkur- und Erdbahn als Geisterlinien, Label „→ Erde“ in Richtung d */
const ghosts = exo
  ? (() => {
      const orbitOf = (id: string, name: string) => {
        const o = solarBodies.find((b) => b.id === id)!.orbit!;
        return { id, name, aAu: o.a[0], e: o.e[0] };
      };
      const earthLabel = exo.distancePc != null ? `→ Erde (${formatLightYears(exo.distancePc)})` : '→ Erde';
      return createGhostOrbits(scene, [orbitOf('mercury', 'Merkurbahn'), orbitOf('earth', 'Erdbahn')], earthDirection(exo), earthLabel, scaleCfg, 0);
    })()
  : null;

/** Nachlade-Funktionen der Mond-/Zwergplanetentexturen (ADR 0004) */
const lazyLoaders = new Map<string, () => void>();
const lazyLoaded = new Set<string>();
/** Ringscheiben je Körper für die Label-Verdeckung (ADR 0004); Radien in Szenen-Einheiten, folgen dem Maßstab */
const ringDiscs = new Map<string, RingDisc>();

/** Schweife der Kometen (ADR 0007); in der Sandbox aus, ab 5 AU unsichtbar */
const cometTails: { data: BodyData; root: THREE.Group; tail: CometTail }[] = [];

for (const data of allBodies) {
  const { root, sphere, rings, pickables, loadTexture } = createBody(data, textures, { deferTexture: isLazyTexture(data) });
  if (loadTexture) lazyLoaders.set(data.id, loadTexture);
  scene.add(root);
  const target: FocusTarget = { id: data.id, object: root, radius: 0 };
  focusTargets.set(data.id, target);
  sceneBodies.push({ data, root, sphere, rings, target });
  if (rings) {
    const ringNormal = new THREE.Vector3(); // eine Normale je Scheibe (kein Aliasing)
    const ringMaterial = rings.material as THREE.Material;
    ringDiscs.set(data.id, {
      center: root.position, // Referenz → bleibt aktuell
      get normal() {
        return ringNormal.set(0, 1, 0).applyQuaternion(sphere.quaternion);
      },
      inner: 0,
      outer: 0,
      get solid() {
        return ringMaterial.visible && root.visible;
      },
    });
  }
  spinning.push({ body: data, sphere, meridianDeg: 0 });
  if (data.comet) {
    const tail = createCometTail();
    scene.add(tail.mesh);
    cometTails.push({ data, root, tail });
  }
  pickTargets.push(...pickables);
  const parent = data.parent ? allBodies.find((b) => b.id === data.parent) : undefined;
  if (parent) {
    const line = createOrbitLine([]);
    line.visible = false;
    scene.add(line);
    const moon: MoonBody = {
      data,
      parent,
      parentRoot: focusTargets.get(parent.id)!.object as THREE.Group,
      root,
      line,
      detailRadius: 0,
      visible: false,
      rebuildDays: moonRebuildDays(data.orbit!),
      epochJd: -Infinity,
      scaleStamp: -1,
      segments: moonOrbitSegments(data.orbit!, data.radiusKm),
      au: [],
      scenePts: [],
    };
    moons.push(moon);
    moonById.set(data.id, moon);
  } else if (data.orbit) {
    const line = createOrbitLine([]);
    scene.add(line);
    orbiting.push({ id: data.id, orbit: data.orbit, rebuildDaysReal: orbitRebuildDays(data.orbit, data.radiusKm), epochJd: 0, root, line, au: [], scenePts: [] });
  }
}

// Ein wiederverwendetes Fokusobjekt für über die Suche gewählte Asteroiden (ADR 0003, M6.5b): Kugel, Label, Bahnlinie wie ein Zwergplanet
const asteroid = createAsteroidFocus(textures);
{
  scene.add(asteroid.root, asteroid.line);
  const target: FocusTarget = { id: asteroid.data.id, object: asteroid.root, radius: 0 };
  focusTargets.set(target.id, target);
  sceneBodies.push({ data: asteroid.data, root: asteroid.root, sphere: asteroid.root.children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh)!, target });
}
// Besucherstern (ADR 0005, M8.8): Sonnenmaterial, Radius der Sonne, nur in der Sandbox sichtbar; nicht wählbar (nicht in focusTargets/pickTargets)
const sunData = solarBodies.find((b) => b.id === 'sun')!;
const VISITOR_DATA: BodyData = { ...sunData, id: VISITOR_ID, name: 'Besucherstern', color: '#ffd27f' };
const visitor = createBody(VISITOR_DATA, textures);
visitor.root.visible = false;
scene.add(visitor.root);
const visitorTarget: FocusTarget = { id: VISITOR_ID, object: visitor.root, radius: 0 };
sceneBodies.push({ data: VISITOR_DATA, root: visitor.root, sphere: visitor.sphere, target: visitorTarget });

/** Bahneintrag des Fokusobjekts; wird bei der ersten Auswahl in `orbiting` aufgenommen (vorher gäbe es keine Elemente) */
let asteroidOrbit: OrbitingBody | null = null;
/** Index des gewählten Asteroiden in `belt.data` */
let asteroidIndex = -1;

/** Radien, Ausdehnung (Ringe) und Übersichtsradius für den aktuellen Maßstab */
function applyRadii(): void {
  scaleStamp++;
  overviewRadius = overviewRadiusOf(bodies, scaleCfg);
  ghosts?.update(scaleCfg, overviewRadius);
  for (const { data, root, rings, target } of sceneBodies) {
    const moon = moonById.get(data.id);
    target.radius = moon ? sceneMoonRadius(data.radiusKm, moon.parent.radiusKm, scaleCfg) : sceneRadius(data.radiusKm, scaleCfg);
    target.extent = moon ? target.radius : sceneExtent(data, scaleCfg);
    root.scale.setScalar(target.radius);
    if (rings && data.rings) {
      const inner = ringRadiusInBodyRadii(data.rings.innerKm, data.radiusKm, scaleCfg);
      const outer = ringRadiusInBodyRadii(data.rings.outerKm, data.radiusKm, scaleCfg);
      setRingRadii(rings, inner, outer);
      const disc = ringDiscs.get(data.id);
      if (disc) {
        disc.inner = inner * target.radius;
        disc.outer = outer * target.radius;
      }
    }
    if (moon) moon.detailRadius = moonDetailRadius(data.orbit!, moon.parent.radiusKm, scaleCfg);
  }
  for (const t of markerTargets.values()) {
    const sat = satelliteRecords.get(t.id);
    t.radius = sat ? satelliteFocusRadius(sat, scaleCfg) : sceneRadius(CRAFT_FOCUS_RADIUS_KM, scaleCfg);
  }
  // Raumsonden-Begegnungen: Detailstufe des Planetensystems = größter Mond-Detailradius, mindestens 10 Radien
  for (const b of bodies) {
    detailRadii.set(b.id, Math.max(10 * sceneRadius(b.radiusKm, scaleCfg), ...moons.filter((m) => m.parent.id === b.id).map((m) => m.detailRadius)));
  }
}

/** Ein Label samt Verdeckungsdaten; `data` liefert Typ, Radius und Id für die Priorität */
interface LabelEntry {
  root: THREE.Object3D;
  label: CSS2DObject;
  others: Sphere[];
  ringsOthers: RingDisc[];
  moon: MoonBody | undefined;
  data: { id: string; type: BodyType | 'spacecraft' | 'satellite'; radiusKm: number };
  /** Raumsonden und Satelliten: nur sichtbar, wenn aktiv */
  craft?: { active: boolean };
  /** Besucherstern: nur sichtbar, solange er in der Sandbox existiert */
  visitor?: boolean;
  /** `false`: nicht wählbar (Besucherstern, GPS, GEO) */
  pickable?: boolean;
}
/** Verdeckende Kugel eines Fokusziels; `center` ist eine Referenz auf root.position, `radius` ein Getter (Maßstab, Gruppen: verborgen verdeckt nichts) */
function occluder(t: FocusTarget): Sphere {
  return {
    center: t.object.position,
    get radius() {
      return t.object.visible ? t.radius : 0;
    },
  };
}
/** Labels, deren Anker hinter einem anderen Körper liegt, ausblenden (CSS-Labels kennen keinen Tiefenpuffer) */
const labelEntries: LabelEntry[] = [...focusTargets.values()].flatMap((t) => {
  const moon = moonById.get(t.id);
  const label = t.object.children.find((c): c is CSS2DObject => c instanceof CSS2DObject);
  const others: Sphere[] = [...focusTargets.values()].filter((o) => o !== t).map(occluder);
  // Ringe aller anderen Körper (der eigene Ring verdeckt das eigene Label nicht)
  const ringsOthers = [...ringDiscs.entries()].filter(([id]) => id !== t.id).map(([, d]) => d);
  const data = t.id === asteroid.data.id ? asteroid.data : allBodies.find((b) => b.id === t.id)!;
  return label ? [{ root: t.object, label, others, ringsOthers, moon, data }] : [];
});
const labelAnchor = new THREE.Vector3();
/** Labelgröße je Text (einmal per offsetWidth/offsetHeight gemessen; verborgene Labels haben 0 → Schätzung, nicht gecacht) */
const labelSizes = new Map<string, { w: number; h: number }>();
function labelSize(el: HTMLElement): { w: number; h: number } {
  const text = el.textContent ?? '';
  let size = labelSizes.get(text);
  if (!size) {
    if (el.style.display !== 'none' && el.offsetWidth > 0) { // display:none → 0 und jeder Zugriff erzwänge ein Layout
      size = { w: el.offsetWidth, h: el.offsetHeight };
      labelSizes.set(text, size);
    } else size = { w: text.length * 7 + 12, h: 20 };
  }
  return size;
}
const labelRects: LabelRect[] = labelEntries.map(() => ({ x: 0, y: 0, w: 0, h: 0, priority: 0, visible: false }));
function addLabelEntry(entry: LabelEntry): void {
  labelEntries.push(entry);
  labelRects.push({ x: 0, y: 0, w: 0, h: 0, priority: 0, visible: false });
}
{
  const label = visitor.root.children.find((c): c is CSS2DObject => c instanceof CSS2DObject)!;
  const others: Sphere[] = [...focusTargets.values()].map(occluder);
  const visitorSphere: Sphere = { center: visitor.root.position, get radius() { return visitor.root.visible ? visitorTarget.radius : 0; } };
  for (const e of labelEntries) e.others.push(visitorSphere); // Planeten hinter dem Besucher werden verdeckt
  addLabelEntry({ root: visitor.root, label, others, ringsOthers: [...ringDiscs.values()], moon: undefined, data: VISITOR_DATA, visitor: true, pickable: false });
}
if (referenceOrbits) {
  scene.add(referenceOrbits.group);
  const others: Sphere[] = [...focusTargets.values()].map(occluder);
  for (const orbit of referenceOrbits.orbits) {
    // Nicht wählbar (ADR 0011): kein Fokus, kein Listeneintrag
    addLabelEntry({ root: orbit.root, label: orbit.label, others, ringsOthers: [...ringDiscs.values()], moon: undefined, data: { id: orbit.id, type: 'satellite', radiusKm: -1 }, craft: orbit, pickable: orbit.pickable }); // −1: weicht den wählbaren Satelliten aus
  }
}
function updateLabelVisibility(): void {
  const width = renderer.domElement.clientWidth;
  const height = renderer.domElement.clientHeight;
  const focusedId = cameraController.focused?.id;
  labelEntries.forEach(({ root, label, others, ringsOthers, moon, data, craft, visitor: isVisitor }, i) => {
    // Direkt aus Position und Skalierung (matrixWorld wird erst beim Rendern aktualisiert); root rotiert nicht
    labelAnchor.copy(label.position).multiply(root.scale).add(root.position);
    // Die fokussierte Sonde verdeckt nichts: Körper davor sind halbtransparent (M12.5)
    const clear = craft !== undefined && data.id === focusedId;
    const visible = root.visible && (isVisitor ? sandbox.hasVisitor : !sandbox.active || SANDBOX_IDS.has(data.id)) && (!moon || moon.visible) && (root !== asteroid.root || asteroid.num !== null) && (!craft || craft.active) && (clear || (!isOccluded(camera.position, labelAnchor, others) && !isOccludedByRing(camera.position, labelAnchor, ringsOthers)));
    const rect = labelRects[i];
    rect.visible = visible;
    label.visible = visible;
    if (!visible) return;
    labelAnchor.project(camera); // NDC; hinter der Kamera blendet CSS2DRenderer das Label ohnehin aus
    rect.visible = labelAnchor.z >= -1 && labelAnchor.z <= 1;
    rect.x = (labelAnchor.x * 0.5 + 0.5) * width;
    rect.y = (-labelAnchor.y * 0.5 + 0.5) * height;
    const size = labelSize(label.element);
    rect.w = size.w;
    rect.h = size.h;
    rect.priority = labelPriority(root === asteroid.root ? 'asteroid' : data.type, data.radiusKm, data.id === focusedId);
  });
  const show = declutter(labelRects);
  // `labels` erst nach dem Declutter: `rect.visible` bleibt, die Körper sind weiter per Raycast und Toleranz wählbar (ADR 0010)
  const noLabels = hidden.has('labels');
  labelEntries.forEach(({ label }, i) => {
    if (label.visible && (noLabels || !show[i])) label.visible = false;
  });
}

/** Referenzradius für den Linien-Anker: bei Mond- und Erdorbiter-Fokus der Elternkörper (sonst Neuverankerung jeden Frame, Radius ≪ Bewegung) */
function anchorReferenceRadius(): number {
  const focused = cameraController.focused ?? sunTarget;
  const moon = moonById.get(focused.id);
  const parent = moon?.parent.id ?? (satelliteRecords.get(focused.id)?.source === 'elements' ? 'earth' : undefined);
  return (parent ? focusTargets.get(parent)! : focused).radius;
}

const moonRel: Vec3 = [0, 0, 0];
const cometMotion: Vec3 = [0, 0, 0];
function updatePositions(): void {
  if (sandbox.active) {
    // Sandbox (M8.6): heliozentrisch zur Sandbox-Sonne; Monde, Gürtel und Sonden sind aus
    for (const id of SANDBOX_IDS) positions.set(id, sandbox.position(id));
    for (const { id, root } of orbiting) if (SANDBOX_IDS.has(id)) root.position.set(...toScene(positions.get(id)!, scaleCfg));
    for (const m of moons) m.root.position.copy(m.parentRoot.position); // ausgeblendete Monde: im Elternkörper, damit sie nichts verdecken
    for (const { tail } of cometTails) tail.mesh.visible = false;
    if (sandbox.hasVisitor) {
      const p = sandbox.position(VISITOR_ID);
      positions.set(VISITOR_ID, p);
      visitor.root.position.set(...toScene(p, scaleCfg));
      visitor.root.visible = true;
    } else {
      positions.delete(VISITOR_ID);
      visitor.root.visible = false;
    }
    return;
  }
  heliocentricPositions(allBodies, clock.jd, positions); // Map und Vektoren werden wiederverwendet
  // Fokus-Asteroid: Position in double (Float32-Punkte wären im realen Maßstab ≈ 27 km daneben), gleiche Kette wie die Planeten
  if (belt && asteroid.num !== null) positions.set(asteroid.data.id, beltPosition(belt.data, asteroidIndex, clock.jd));
  for (const { id, root } of orbiting) root.position.set(...toScene(positions.get(id)!, scaleCfg));
  for (const { data, root, tail } of cometTails) {
    const p = positions.get(data.id)!;
    // Ausgeblendet oder zu fern: kein Schweif, also auch keine zweite Kepler-Lösung
    if (!root.visible || Math.hypot(...p) >= TAIL_MAX_AU) {
      tail.mesh.visible = false;
      continue;
    }
    // Bewegungsrichtung für die Krümmung des Staubschweifs aus der Bahn selbst (0,01 d später)
    const next = heliocentricPosition(data.orbit!, clock.jd + 0.01);
    cometMotion[0] = next[0] - p[0];
    cometMotion[1] = next[1] - p[1];
    cometMotion[2] = next[2] - p[2];
    tail.update(p, cometMotion, { tailAu1: data.comet!.tailAu1, radiusKm: data.radiusKm }, scaleCfg, root.position, true);
  }
  // Mond = Elternkörper + Versatz nach Mondgesetz (Richtung exakt, Abstand in Elternradien komprimiert)
  for (const m of moons) {
    const p = positions.get(m.parent.id)!;
    const q = positions.get(m.data.id)!;
    moonRel[0] = q[0] - p[0];
    moonRel[1] = q[1] - p[1];
    moonRel[2] = q[2] - p[2];
    sceneMoonOffset(moonRel, m.parent.radiusKm, scaleCfg, moonOffset);
    m.root.position.set(...moonOffset).add(m.parentRoot.position);
  }
}

/** Detailstufe (Label + Bahnlinie) und Linienaufbau der sichtbaren Mondbahnen; nach der Kamerabewegung aufrufen */
function updateMoons(): void {
  for (const m of moons) {
    m.visible = m.root.visible && !sandbox.active && isMoonDetailVisible(camera.position.distanceTo(m.parentRoot.position), m.detailRadius, m.parent.id === focusedSystem);
    m.line.visible = m.visible && !hidden.has('orbits');
    if (!m.visible) continue;
    if (moonLineStale(clock.jd, m.epochJd, m.rebuildDays)) {
      m.epochJd = clock.jd;
      m.au = orbitPoints(m.data.orbit!, clock.jd, m.segments);
      m.scaleStamp = -1;
    }
    if (m.scaleStamp !== scaleStamp) {
      if (m.scenePts.length !== m.au.length) m.scenePts = m.au.map(() => [0, 0, 0] as Vec3);
      m.au.forEach((p, i) => sceneMoonOffset(p, m.parent.radiusKm, scaleCfg, m.scenePts[i])); // in-place: läuft pro Frame im Übergang
      m.scaleStamp = scaleStamp;
      updateOrbitLine(m.line, m.scenePts); // Vertices relativ zum Elternkörper (Anker = Elternkörper, siehe unten)
    }
    m.line.position.copy(m.parentRoot.position);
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
    // Gebundene Monde immer exakt: Ihr Nullmeridian muss zum Planeten zeigen, solange die Bahn exakt läuft
    s.meridianDeg = body.synchronous
      ? primeMeridianDeg(body.rotation, clock.jd)
      : displayedMeridianDeg(body.rotation, clock.jd, simDaysPerSecond, s.meridianDeg, dtSeconds);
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

/** Planetenposition (AU) für Raumsonden: aktueller Zeitpunkt aus `positions`, Abschnittsgrenzen und Spurvertices einmal gerechnet und gecacht */
const planetCache = new Map<string, Vec3>();
const planetAt: PlanetPosition = (id, jd) => {
  if (jd === clock.jd) {
    const now = positions.get(id);
    if (now) return now;
  }
  const key = `${id}@${jd}`;
  let p = planetCache.get(key);
  if (!p) {
    p = [...heliocentricPositions(allBodies, jd).get(id)!] as Vec3;
    planetCache.set(key, p);
  }
  return p;
};
const planetFrames = new Map<string, PlanetFrame>();
/** Szenenposition, Radius und Detailstufe eines Planeten für die Raumsonden (M8.2) */
function planetFrame(id: string): PlanetFrame | undefined {
  const target = focusTargets.get(id);
  const data = bodies.find((b) => b.id === id);
  if (!target || !data) return undefined;
  let frame = planetFrames.get(id);
  if (!frame) planetFrames.set(id, (frame = { position: [0, 0, 0], radiusKm: data.radiusKm, detail: false }));
  target.object.position.toArray(frame.position);
  frame.detail = isMoonDetailVisible(camera.position.distanceTo(target.object.position), detailRadii.get(id) ?? 0, id === focusedSystem);
  return frame;
}

if (!exo) void loadSpacecraft().then((data) => {
  if (!data) {
    loaded.crafts = true;
    resolveMarkerFocus();
    return;
  }
  const craftScene = createSpacecraftScene(data.entries, data.tracks, planetAt);
  scene.add(craftScene.group);
  craftScene.crafts.forEach((craft) => {
    const others: Sphere[] = [...focusTargets.values()].map(occluder);
    addLabelEntry({ root: craft.root, label: craft.label, others, ringsOthers: [...ringDiscs.values()], moon: undefined, data: { id: craft.id, type: 'spacecraft', radiusKm: 1000 }, craft });
  });
  spacecraft = craftScene;
  applyVisibility();
  craftScene.crafts.forEach((obj, i) => {
    const entry = data.entries[i];
    const track = data.tracks[i];
    const coverage = trackCoverage(track);
    const encounters = displayEncounters(entry).map((e) => ({
      label: encounterLabel(allBodies.find((b) => b.id === e.body)?.name ?? e.body, e.arrivalJd, e.closestKm),
      jd: encounterJumpJd(e, coverage),
    }));
    crafts.set(entry.id, { entry, track, coverage, encounters });
    markerTargets.set(entry.id, { id: entry.id, object: obj.root, radius: 0 });
  });
  applyRadii();
  bodyList.setSpacecraft(data.entries);
  loaded.crafts = true;
  resolveMarkerFocus();
});

if (!exo) void loadBelt().then((data) => {
  if (!data) {
    if (pendingFocus && parseAsteroidId(pendingFocus) !== null) pendingFocus = null;
    return;
  }
  belt = createBeltPoints(data);
  scene.add(belt.points);
  applyVisibility();
  bodyList.setBelt(data);
  if (pendingFocus && parseAsteroidId(pendingFocus) !== null) resolvePendingFocus(data.num.includes(parseAsteroidId(pendingFocus)!));
});

if (!exo) void loadSatellites().then((data) => {
  if (!data) {
    loaded.satellites = true;
    resolveMarkerFocus();
    return;
  }
  const satelliteScene = createSatelliteScene(data);
  scene.add(satelliteScene.group);
  satellites = satelliteScene;
  satelliteScene.satellites.forEach((obj, i) => {
    const sat = data[i];
    const others: Sphere[] = [...focusTargets.values()].map(occluder);
    addLabelEntry({ root: obj.root, label: obj.label, others, ringsOthers: [...ringDiscs.values()], moon: undefined, data: { id: obj.id, type: 'satellite', radiusKm: 0 }, craft: obj });
    satelliteRecords.set(obj.id, sat);
    // Erdorbiter: Blick senkrecht von oben auf die ganze Erde, die Kamera dreht mit (M14.5)
    markerTargets.set(obj.id, { id: obj.id, object: obj.root, radius: 0, center: sat.source === 'elements' ? focusTargets.get('earth')! : undefined });
  });
  applyRadii();
  bodyList.setSatellites([...satelliteRecords.values()]);
  loaded.satellites = true;
  resolveMarkerFocus();
});

/** Link-Fokus auf Sonde oder Satellit, sobald bekannt (ADR 0011); Asteroiden löst der Gürtel auf */
function resolveMarkerFocus(): void {
  if (!pendingFocus || parseAsteroidId(pendingFocus) !== null) return;
  const action = pendingMarkerFocus(pendingFocus, [loaded.crafts ? crafts : null, loaded.satellites ? satelliteRecords : null]);
  if (action !== 'wait') resolvePendingFocus(action === 'select');
}

/** Link-Fokus, jetzt geladen: auswählen (`found`) oder verwerfen */
function resolvePendingFocus(found: boolean): void {
  const id = pendingFocus;
  pendingFocus = null;
  if (id && found) select(id, false);
}

// --- Kamera & Auswahl -------------------------------------------------------------------------

const cameraController = new CameraController(camera, controls.target, overviewRadius);

const sun = bodies.find((b) => b.type === 'star')!;
const sunTarget = focusTargets.get(sun.id)!;
/** Sandbox-Zustand (M8.6) vor der Körperliste: deren erstes render() fragt die Wählbarkeit ab */
const sandbox = createSandbox();
const bodyList = createBodyList(
  document.getElementById('body-list')!,
  allBodies,
  select,
  () => panels.openList(),
  (id) => isSelectableIn(sandbox.active, id),
  // Asteroiden-Treffer heißen 'asteroid:N', das Fokusobjekt 'asteroid'
  () => ({ hidden, reveal: focusId === asteroid.data.id && asteroid.num !== null ? new Set([...reveal, asteroidId(asteroid.num)]) : reveal }),
);
const visibilityPanel = createVisibilityPanel(document.getElementById('body-list')!, exo !== null, () => ({ hidden, sandbox: sandbox.active }), setHidden, home);

/** „Home“ (M13.7): nur aus Ereignissen aufgerufen, dann steht alles unten Deklarierte */
function home(): void {
  goHome(
    {
      clock,
      scale: scaleTransition,
      setSpeed: timeControls.setSpeed,
      showScale: scaleToggle.setReal,
      setSandbox,
      setSky: (on) => skyMode.set(on),
      setHidden,
      onTimeJump,
      select,
      resetUi: () => {
        bodyList.reset();
        visibilityPanel.close();
        eventList.close();
        skyPanel?.reset();
        panels.reset();
      },
      syncUrl: () => syncShareUrl(performance.now(), true),
    },
    initialState(shareCtx, dateToJd(new Date())),
  );
}

function setHidden(next: HiddenGroups): void {
  hidden = next;
  hideKey = formatHide(next);
  applyVisibility(); // die URL folgt im nächsten Frame über `shareKeyNow`
}
/** Begegnungs-Button (M8.3): Sprung zum Zeitpunkt, Geschwindigkeit „1 Stunde/s“ vorwärts; der Fokus bleibt */
const infoPanel = createInfoPanel(document.getElementById('info-panel')!, (jd) => {
  clock.jd = jd;
  clock.direction = 1;
  clock.paused = false;
  timeControls.setSpeed(1 / 24);
  onTimeJump();
}, () => panels.afterDetails());
createSystemSwitch(document.getElementById('body-panel')!, exo, exoSystems);
const panels = createPanels(document.getElementById('body-panel')!, document.getElementById('time-controls')!, () => infoPanel.collapse());

/** Asteroid aus der Suche: Fokusobjekt umstellen (Kugel, Label, Bahnlinie wiederverwendet), Bahn in double neu bauen */
function showAsteroid(num: number): string | null {
  const i = belt ? belt.data.num.indexOf(num) : -1;
  if (!belt || i < 0) return null;
  asteroidIndex = i;
  asteroid.show(belt.data, i);
  if (!asteroidOrbit) {
    asteroidOrbit = { id: asteroid.data.id, orbit: asteroid.data.orbit!, rebuildDaysReal: Infinity /* feste Ellipse: nie veraltet */, epochJd: 0, root: asteroid.root, line: asteroid.line, au: [], scenePts: [] };
    orbiting.push(asteroidOrbit);
  }
  asteroidOrbit.orbit = asteroid.data.orbit!;
  rebuildOrbitPoints(asteroidOrbit);
  controls.target.toArray(orbitAnchor);
  updateOrbitLine(asteroid.line, asteroidOrbit.scenePts, orbitAnchor);
  positions.set(asteroid.data.id, beltPosition(belt.data, i, clock.jd));
  asteroid.root.position.set(...toScene(positions.get(asteroid.data.id)!, scaleCfg));
  applyRadii(); // Radius des Fokusobjekts
  return asteroid.data.id;
}

/** `brake`: Auswahl durch den User; ein Link stellt nur die gespeicherte Ansicht her (ADR 0011, M14.5) */
function select(requested: string | null, brake = true): void {
  pendingFocus = null; // eine Auswahl des Nutzers verwirft den noch nicht geladenen Link-Fokus
  if (requested && !isSelectableIn(sandbox.active, requested)) return; // Monde, Gürtel, Sonden: in der Sandbox aus (Liste/Suche bieten sie dort nicht an)
  const num = requested ? parseAsteroidId(requested) : null;
  const id = num !== null ? showAsteroid(num) : requested;
  if ((num === null || id === null) && asteroid.num !== null) {
    asteroid.hide();
    applyRadii(); // Radius 0: das verborgene Fokusobjekt verdeckt keine Labels
  }
  const craft = id ? crafts.get(id) : undefined;
  const sat = id ? satelliteRecords.get(id) : undefined;
  // Außerhalb der Abdeckung → nächstes abgedecktes Datum
  const coverage = craft?.coverage ?? (sat && (sat.source === 'track' ? trackCoverage(sat.track) : [sat.startJd, sat.endJd] as [number, number]));
  if (coverage) {
    // Satellit hinter dem Datenende (Gaia abgeschaltet): anhalten, sonst wäre er sofort wieder weg
    if (sat && clock.jd > coverage[1]) clock.paused = true;
    const jd = clampToCoverage(coverage, clock.jd);
    if (jd !== clock.jd) {
      clock.jd = jd;
      onTimeJump();
    }
  }
  // Erdorbiter bremsen (vor `updateSatellites`: bei schneller Zeit säße der Marker am Ringpunkt)
  if (brake && sat?.source === 'elements') timeControls.setSpeed(slowedSpeed(clock.rate, orbitPeriodDays(sat)));
  const target = id ? (focusTargets.get(id) ?? markerTargets.get(id)) : undefined;
  // Sichtbarkeit vor der Sondenposition: ein gewähltes ausgeblendetes Objekt erscheint allein, der Marker muss vor dem Flug stehen (ADR 0010)
  focusId = target?.id ?? null;
  eventReveal = [];
  focusedSystem = craft ? craftFocusSystem(craft.track, clock.jd) : sat ? 'earth' : focusedSystemId(target ? allBodies.find((b) => b.id === target.id) : undefined);
  applyVisibility();
  if (craft) updateSpacecraft();
  if (sat) updateSatellites(); // wie oben: Marker vor dem Flug
  craftModels.focus((craft ? spacecraft?.crafts.find((c) => c.id === id) : satellites?.satellites.find((s) => s.id === id)) ?? null);
  // L2-Teleskope von außen anfliegen: Erde und Sonne liegen in Blickrichtung (Erdorbiter: senkrecht, `target.center`)
  if (target) cameraController.focus(target, sat?.source === 'track' ? outwardViewDirection(target.object.position, focusTargets.get('earth')!.object.position) : undefined);
  else cameraController.overview();
  panels.afterSelect();
  bodyList.setActive(requested && num !== null && id ? requested : target ? target.id : null);
  loadSystemTextures();
}

function loadSystemTextures(): void {
  for (const lazyId of lazyTextureIds(focusedSystem, allBodies, lazyLoaded)) lazyLoaders.get(lazyId)?.();
}

/** Fokus-Sonde: `focusedSystemId` ist der Begegnungskörper und wechselt mit jd (M8.3) */
function updateCraftSystem(): void {
  const id = cameraController.focused?.id;
  const craft = id ? crafts.get(id) : undefined;
  if (!craft) return;
  const system = craftFocusSystem(craft.track, clock.jd);
  if (system === focusedSystem) return;
  focusedSystem = system;
  applyVisibility();
  loadSystemTextures();
}

/** Nach der Kamera: Modellgröße (Abstand zur Oberfläche des Begegnungskörpers), Antenne zur Erde, Huygens */
function updateCraftModel(): void {
  const focused = cameraController.focused;
  const sat = focused ? satelliteRecords.get(focused.id) : undefined;
  if (!focused || (!crafts.has(focused.id) && !sat)) return;
  const earth = focusTargets.get('earth')!.object.position;
  if (sat) {
    // Erdorbiter schneller als 1 Umlauf/s: wie der Punkt (ADR 0011) verschwindet auch das Modell
    const fast = orbitsTooFast(sat, clock.paused ? 0 : clock.rate);
    craftModels.update(camera.position, focused.radius, earth, clock.jd, undefined, fast);
    return;
  }
  const planet = focusedSystem ? focusTargets.get(focusedSystem) : undefined;
  // Ohne Begegnung kann der versetzte Marker trotzdem knapp über einer Kugel stehen (M12.5): nächste Oberfläche
  const h = Math.min(...(planet ? [planet] : [...focusTargets.values()].filter((t) => t.radius > 0 && t.object.visible)).map((t) => focused.object.position.distanceTo(t.object.position) - t.radius));
  craftModels.update(camera.position, focused.radius, earth, clock.jd, h);
}

/** Nach der Kamera (M12.5): Körper vor oder um die fokussierte Sonde bzw. den Satelliten samt Ringen halbtransparent, alle anderen deckend */
let anyFaded = false;
function updateCraftFade(): void {
  const focused = cameraController.focused;
  // Außerhalb der Abdeckung ist die Sonde unsichtbar: nichts ausblenden
  const craft = focused && focused.object.visible && markerTargets.has(focused.id) ? focused : null;
  if (!craft && !anyFaded) return;
  anyFaded = false;
  for (const { data, root, sphere, rings, target } of sceneBodies) {
    const disc = ringDiscs.get(data.id);
    const faded =
      craft !== null &&
      (hidesTarget(camera.position, craft.object.position, craft.radius / 2, { center: root.position, radius: target.radius }) ||
        (disc !== undefined && isOccludedByRing(camera.position, craft.object.position, [disc])));
    setFaded(sphere, faded);
    if (rings) setFaded(rings, faded, true);
    anyFaded ||= faded;
  }
}

function onTimeJump(): void {
  eventList.invalidate();
  syncShareUrl(performance.now(), true);
  if (sandbox.active) {
    sandbox.restart(clock.jd); // Datumssprung = Neustart ab diesem Datum
    trails.clear();
  }
  rebuildOrbits();
  updatePositions();
}

function craftShown(id: string): boolean {
  return !hidden.has('crafts') || reveal.has(id);
}

/** In beiden Zweigen der Hauptschleife: in der Sandbox blendet die Szene sich selbst aus */
function updateSatellites(): void {
  const earth = (satellites || referenceOrbits) && planetFrame('earth');
  if (!earth) return;
  const ctx = {
    jd: clock.jd,
    cfg: scaleCfg,
    scaleStamp,
    earth: earth.position,
    detail: earth.detail,
    focusId,
    group: !hidden.has('sats'),
    sandbox: sandbox.active,
    tracks: !hidden.has('orbits'),
    simDaysPerSecond: clock.paused ? 0 : clock.rate,
  };
  satellites?.update(ctx);
  referenceOrbits?.update(ctx);
}

function updateSpacecraft(): void {
  spacecraft?.update({ jd: clock.jd, cfg: scaleCfg, scaleStamp, anchor: orbitAnchor, planetAt, planet: planetFrame, shown: craftShown, tracks: !hidden.has('orbits') });
}

// Hit-Test (ADR 0004): Labelrechteck → Raycast → nächster projizierter Körper; Labels selbst sind durchlässig
const raycastPick = createRaycastPick(renderer.domElement, camera, pickTargets);
const coarsePointer = window.matchMedia('(pointer: coarse)');
const bodyPoint = new THREE.Vector3();
function pickAt(clientX: number, clientY: number, pointerType: string): string | null {
  const canvasRect = renderer.domElement.getBoundingClientRect();
  const point = { x: clientX - canvasRect.left, y: clientY - canvasRect.top };
  const width = renderer.domElement.clientWidth;
  const height = renderer.domElement.clientHeight;
  const labels: ScreenLabel[] = [];
  const bodies: ScreenBody[] = [];
  labelEntries.forEach(({ root, label, pickable }, i) => {
    // Nicht wählbare Einträge: kein Treffer, kein Zeiger-Cursor, verdrängen keinen Planeten
    const rect = labelRects[i];
    const id = label.element.dataset.id!; // wie beim Label-Klick zuvor: das Asteroiden-Label trägt die Nummer ('asteroid:N'), nicht die Fokus-ID
    if (label.visible) labels.push({ id, x: rect.x, y: rect.y, w: rect.w, h: rect.h, priority: rect.priority, pickable }); // vom Declutter ausgeblendete Labels sind nicht trefferbar
    if (!rect.visible) return; // Verdeckung/Detailstufe (vor Declutter): der Körper selbst bleibt trefferbar
    bodyPoint.copy(root.position).project(camera);
    if (bodyPoint.z < -1 || bodyPoint.z > 1) return;
    bodies.push({ id, x: (bodyPoint.x * 0.5 + 0.5) * width, y: (-bodyPoint.y * 0.5 + 0.5) * height, pickable });
  });
  const radius = coarsePointer.matches || pointerType === 'touch' ? PICK_RADIUS_COARSE_PX : PICK_RADIUS_PX;
  return pickScreen(point, labels, () => raycastPick(clientX, clientY), bodies, radius);
}
onPointerClick(renderer.domElement, (e) => {
  const id = pickAt(e.clientX, e.clientY, e.pointerType);
  if (id) select(id);
});
// Hover: Cursor zeigt Klickbarkeit (nur Maus)
renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || e.buttons !== 0) return;
  renderer.domElement.style.cursor = pickAt(e.clientX, e.clientY, 'mouse') ? 'pointer' : '';
});

const timeControlsRoot = document.getElementById('time-controls')!;
const timeControls = createTimeControls(timeControlsRoot, clock, onTimeJump, () => {
  syncShareUrl(performance.now(), true);
  return window.location.href;
});
const scaleTransition = createScaleTransition(SCALE_TRANSITION_SECONDS);
const scaleToggle = createScaleToggle(timeControlsRoot, () => {
  toggleTarget(scaleTransition);
  scaleToggle.setReal(scaleTransition.target === 1); // zeigt das Ziel, auch während des Übergangs
});
scaleToggle.setReal(false);
/** Ereignis-Liste (M10.7): „Springe zu“ wie der Begegnungs-Button; aus in Sandbox und Exosystem */
const eventList = createEventList(timeControlsRoot, () => allBodies, (j) => {
  clock.jd = j.jd;
  clock.direction = 1;
  clock.paused = false;
  // Im Himmel langsam und mit Blick auf den Körper (M16.9); die Auswahl im Weltraum wirkt nach der Rückkehr
  timeControls.setSpeed(skyMode.on ? Math.min(j.daysPerSecond, SKY_EVENT_RATE) : j.daysPerSecond);
  if (skyMode.view) pickInSky(j.sky);
  onTimeJump();
  select(j.focus);
  eventReveal = j.reveal;
  applyVisibility();
});
eventList.setEnabled(!exo);

// --- Sandbox (ADR 0005, M8.6) --------------------------------------------------------------------
const trails = createTrails(
  allBodies
    .filter((b) => SANDBOX_IDS.has(b.id) && b.orbit) // die Sonne ruht im Ursprung der Anzeige
    .map((b): TrailSpec => ({ id: b.id, color: b.color, periodDays: keplerPeriodDays(b.orbit!.a[0]) }))
    .concat([{ id: VISITOR_ID, color: VISITOR_DATA.color }]),
);
scene.add(trails.group);

/**
 * Einzige Stelle, die Körper, Bahnlinien, Gürtel, Sonden, Spuren, habitable Zone und Vergleichsbahnen schaltet (Sandbox und Gruppen, ADR 0010).
 * Liste und „Anzeige“-Abschnitt werden mitgezogen. Mondlinien folgen `updateMoons`, Labels `updateLabelVisibility`, Sondenmarker und -spuren dem `SpacecraftContext`, Kugel und Label des Fokus-Asteroiden `asteroidFocus`.
 */
function applyVisibility(): void {
  const on = sandbox.active;
  reveal = new Set([focusId, focusedSystem, ...eventReveal].filter((id) => id !== null));
  for (const { data, root } of sceneBodies) {
    if (root === asteroid.root || root === visitor.root) continue;
    root.visible = (!on || SANDBOX_IDS.has(data.id)) && isShown(data, hidden, reveal, moonById.get(data.id)?.parent);
  }
  visitor.root.visible = on && sandbox.hasVisitor;
  const orbitLines = !hidden.has('orbits');
  for (const o of orbiting) o.line.visible = orbitLines && !on && o.root.visible;
  if (belt) belt.points.visible = !on && !hidden.has('belt');
  if (spacecraft) spacecraft.group.visible = !on;
  // Sandbox-Spur = Bahnlinie des Körpers; der Besucherstern hat keine Gruppe (und kein Fokusziel)
  trails.setVisible((id) => on && orbitLines && (id === VISITOR_ID || focusTargets.get(id)!.object.visible));
  if (habitable) habitable.mesh.visible = !hidden.has('hz');
  const showGhosts = !hidden.has('ghosts');
  ghosts?.setVisible(showGhosts, showGhosts && !hidden.has('labels'));
  visibilityPanel.update();
  bodyList.redraw();
}

function setSandbox(on: boolean): void {
  if (on === sandbox.active) return;
  if (on) skyMode.set(false);
  if (on) {
    pendingFocus = null; // Asteroid/Sonde sind in der Sandbox nicht wählbar
    const focusedId = cameraController.focused?.id;
    if (focusedId && !SANDBOX_IDS.has(focusedId)) select(null); // Mond, Asteroid oder Sonde im Fokus: zurück zur Übersicht
    sandbox.enter(clock.jd);
    trails.clear();
  } else {
    sandbox.exit();
    positions.delete(VISITOR_ID);
    onTimeJump(); // Verlassen = Kepler beim aktuellen jd
  }
  sandboxControls.setActive(on);
  sandboxControls.setLagging(false);
  timeControls.setSandbox(on);
  skyPanel?.setEnabled(!on);
  eventList.setEnabled(!exo && !on);
  bodyList.refresh(); // Liste und Suchtreffer ohne/mit Monden, Asteroiden, Sonden
  applyVisibility();
  updatePositions();
}
const sandboxControls = createSandboxControls(
  timeControlsRoot,
  () => setSandbox(!sandbox.active),
  () => {
    clock.jd = sandbox.reset();
    trails.clear();
    updatePositions();
  },
  isFormControl,
  (dir) => {
    const id = cameraController.focused?.id;
    if (id && SANDBOX_IDS.has(id)) sandbox.stepMass(id, dir);
  },
  () => {
    sandbox.addVisitor(); // zweiter Klick ersetzt den ersten
    trails.clear(VISITOR_ID);
    updatePositions();
  },
  !exo,
);

// --- Himmel von der Erde (ADR 0013, M16.2) -------------------------------------------------------
const hud = document.getElementById('hud')!;
const spaceHud = hud.textContent;
const SKY_HUD = 'Ziehen: umsehen · Rad/Pinch: zoomen · Leertaste: Pause · V/Esc: zurück ins Weltall · Pos1: alles zurücksetzen';
const homebase = createHomebaseStore(() => window.localStorage);
/** Zeile markieren und hinblicken; `true`: der Körper steht über dem Horizont (oder wird nach einem Zeitsprung geprüft) */
function pickInSky(id: string): boolean {
  skyPanel?.mark(id);
  return skyMode.view?.select(id) ?? false;
}
const skyMode = createSkyMode<SkyView>({
  clock,
  now: () => dateToJd(new Date()),
  setSpeed: timeControls.setSpeed,
  setMaxSpeed: timeControls.setMaxSpeed,
  available: () => !exo && !sandbox.active,
  load: async () => {
    const { createSkyView } = await import('./sky/skyView');
    return createSkyView(
      renderer,
      container,
      homebase.current,
      (): SkySwitches => skyPanel!.switches, // ohne Panel (Exosystem) gibt es keinen Himmel
      pickInSky,
    );
  },
  switched: (on, byUser) => {
    // die Ansicht bleibt im Speicher, das Fenster kann sich inzwischen geändert haben
    skyMode.view?.resize(container.clientWidth, container.clientHeight);
    document.body.classList.toggle('sky', on);
    labelRenderer.domElement.style.display = on ? 'none' : '';
    hud.textContent = on ? SKY_HUD : spaceHud;
    if (byUser) panels.reset(); // Handy: die Panels geben den Himmel frei
    skyPanel?.fade();
    if (!on) {
      skyPanel?.mark(null); // der Blick beginnt beim nächsten Mal wieder vorn
      onTimeJump(); // Bahnen und Positionen zum inzwischen erreichten Zeitpunkt
    }
  },
  wanted: (on) => {
    skyPanel?.setOn(on);
    if (on) skyPanel?.showError('');
  },
  failed: (error) => {
    console.warn('Himmel nicht geladen', error);
    skyPanel?.showError('Himmel konnte nicht geladen werden.');
  },
});
const skyPanel = exo
  ? null
  : createSkyPanel(
      timeControlsRoot,
      document.getElementById('body-panel')!,
      container,
      () => skyMode.on,
      () => skyMode.set(!skyMode.on),
      homebase,
      () => skyMode.view?.setSite(homebase.current),
      (id) => {
        if (pickInSky(id)) panels.afterSelect(); // Handy: die Liste gibt den Blick frei
      },
      () => skyMode.view,
      () => panels.afterSelect(),
    );

/**
 * Maßstab auf den aktuellen Überblendwert setzen (pro Frame während des Übergangs).
 * rescale erhält den Bildausschnitt relativ zum Fokus über alle Frames; den Positionssprung gleicht der Follow aus.
 */
function applyScale(): void {
  const focused = cameraController.focused;
  // Erdorbiter: Der Ausschnitt hängt an der Erdkugel, nicht am Fokusradius
  const framed = focused?.center ?? focused;
  const oldRadius = framed?.radius ?? 1;
  scaleCfg = blendScale(scales.compressed, scales.real, transitionValue(scaleTransition));
  applyRadii();
  rebuildOrbitLines();
  if (habitable) updateHabitableZone(habitable.mesh, habitable.inner, habitable.outer, scaleCfg);
  cameraController.rescale(overviewRadius, framed ? framed.radius / oldRadius : 1);
}

/** Adaptive Qualität (ADR 0004, M7.8): nur abwärts, keine UI; Stufe in console.info */
let quality = initialQuality(forcedLevel(window.location.search) ?? 0);
function applyQuality(): void {
  const q = qualitySettings(quality.level, window.devicePixelRatio);
  renderer.setPixelRatio(q.pixelRatio);
  postProcessing.setSamples(q.samples);
  postProcessing.setBloom(q.bloom);
  resizeBuffers();
  console.info(`Qualitätsstufe ${quality.level}`, q);
}

/** Puffergrößen (ohne Kamera-Refit: ein Qualitätswechsel darf den Zoom nicht zurücksetzen) */
function resizeBuffers(): void {
  const { clientWidth: w, clientHeight: h } = container;
  renderer.setSize(w, h);
  postProcessing.setSize(w, h);
  labelRenderer.setSize(w, h);
}

function resize(): void {
  const { clientWidth: w, clientHeight: h } = container;
  resizeBuffers();
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  cameraController.refitOverview();
  skyMode.view?.resize(w, h);
}
window.addEventListener('resize', resize);
applyQuality();
resize();

applyVisibility();
updatePositions();
updateOrientations(0);
cameraController.snapToOverview();
bodyList.setActive(null);

// --- Teilen-Link: Zustand ↔ URL (ADR 0007, M10.1) ------------------------------------------------
function shareFocus(): string | null {
  const focused = cameraController.focused;
  return pendingFocus ?? (focused && focused.id === asteroid.data.id && asteroid.num !== null ? asteroidId(asteroid.num) : (focused?.id ?? null));
}

/** Schlüssel des diskreten Zustands aus Primitiven (pro Frame, ohne Allokation außer dem String) */
const shareKeyNow = (): string => `${shareFocus()}|${nearestSpeed(clock.rate).key}|${clock.direction}|${clock.paused}|${scaleTransition.target}|${sandbox.active}|${hideKey}|${skyMode.on}`;

function currentShareState(): ShareState {
  return {
    focus: shareFocus(),
    t: shareTFromJd(clock.jd),
    speed: nearestSpeed(clock.rate).key,
    direction: clock.direction,
    paused: clock.paused,
    real: scaleTransition.target === 1,
    sandbox: sandbox.active,
    hide: hidden,
    sky: skyMode.on,
  };
}

/** URL per `replaceState` nachführen: Änderungen am diskreten Zustand sofort, `t` höchstens alle 2 s (oder bei `force`: Sprung, Link kopieren) */
const SHARE_T_INTERVAL_MS = 2000;
function syncShareUrl(nowMs: number, force = false): void {
  const key = shareKeyNow();
  const due = force || key !== shareKey || nowMs - shareLastTMs >= SHARE_T_INTERVAL_MS;
  if (!due) return;
  const state = currentShareState();
  const search = shareSearch(state, window.location.search, shareCtx.defaultSpeed);
  shareKey = key;
  shareLastTMs = nowMs;
  if (search !== window.location.search) window.history.replaceState(null, '', `${window.location.pathname}${search}${window.location.hash}`);
}

if (link.real) {
  scaleTransition.progress = scaleTransition.target = 1; // ohne Animation
  scaleToggle.setReal(true);
  applyScale();
}
if (link.sandbox) setSandbox(true);
if (link.sky) skyMode.set(true, false);
if (link.focus && (focusTargets.has(link.focus) || parseAsteroidId(link.focus) === null)) select(link.focus, false);
else if (link.focus) pendingFocus = link.focus; // Asteroid: nach dem Laden des Gürtels
else if (!exo && !link.sandbox) {
  const raw = new URLSearchParams(window.location.search).get('focus');
  if (raw && /^[a-z0-9_-]+$/i.test(raw)) pendingFocus = raw; // Sonde oder Satellit: nach dem Laden
}
syncShareUrl(performance.now(), true);

/** Wie `planetAt`, aber ohne Cache für Zeitpunkte unmittelbar neben jd (Differenzenquotient der Geschwindigkeit, sonst wüchse der Cache pro Frame) */
const planetAtLive: PlanetPosition = (id, jd) =>
  jd !== clock.jd && Math.abs(jd - clock.jd) < 0.01 ? heliocentricPositions(allBodies, jd).get(id)! : planetAt(id, jd);

function craftInfo(craft: CraftRecord): CraftInfo | null {
  const { track, entry } = craft;
  const pos = spacecraftPosition(track, clock.jd, planetAt);
  const earthAu = earthDistanceAu(track, clock.jd, planetAt);
  const lightHours = lightTimeHours(track, clock.jd, planetAt);
  const speedKmS = spacecraftSpeedKmS(track, clock.jd, planetAtLive);
  if (!pos || earthAu === null || lightHours === null || speedKmS === null) return null; // außerhalb der Abdeckung
  return {
    id: entry.id,
    name: entry.name,
    startJd: entry.startJd,
    sunAu: Math.hypot(pos[0], pos[1], pos[2]),
    earthAu,
    lightHours,
    speedKmS,
    encounters: craft.encounters,
  };
}

/** Info-Panel (ADR 0004, M7.7): nur bei Fokus; Fokus-Asteroid mit Nummer, Name und H; Fokus-Sonde (M8.3) mit Begegnungs-Buttons */
function updateInfoPanel(): void {
  const id = cameraController.focused?.id;
  const craft = id ? crafts.get(id) : undefined;
  if (craft) {
    infoPanel.updateCraft(craftInfo(craft));
    return;
  }
  const sat = id ? satelliteRecords.get(id) : undefined;
  if (sat) {
    infoPanel.updateSatellite(satelliteInfo(sat, clock.jd, positions.get('earth')!));
    return;
  }
  if (id && id === asteroid.data.id && belt && asteroid.num !== null) {
    infoPanel.update(asteroid.data, positions, allBodies, { num: asteroid.num, name: asteroid.data.name, H: belt.data.H[asteroidIndex] });
  } else {
    infoPanel.update(id ? (allBodies.find((b) => b.id === id) ?? null) : null, positions, allBodies, undefined, exo, clock.jd);
  }
}

/** Sandbox (M8.7): Info-Panel und Masse-Zeile für den Fokus-Körper (Planet, Zwergplanet oder Sonne) */
function updateSandboxInfo(): void {
  const id = cameraController.focused?.id;
  const body = id && SANDBOX_IDS.has(id) ? allBodies.find((b) => b.id === id) : undefined;
  if (!body) {
    infoPanel.updateSandbox(null, null);
    sandboxControls.setMass(null, false, false);
    return;
  }
  const k = sandbox.massFactor(body.id);
  const p = sandbox.position(body.id);
  infoPanel.updateSandbox(body, { massFactor: k, sunAu: Math.hypot(p[0], p[1], p[2]), speedKmS: sandbox.speedKmS(body.id) });
  sandboxControls.setMass(massLabel(body.name, k), k > MASS_LEVELS[0], k < MASS_LEVELS[MASS_LEVELS.length - 1]);
}

// --- Hauptschleife ---------------------------------------------------------------------------

let lastFrameMs: number | undefined;
renderer.setAnimationLoop((timeMs: number) => {
  if (lastFrameMs === undefined) performance.mark('first-frame'); // Messpunkt für scripts/measure-start.mjs (ADR 0007)
  const dt = lastFrameMs === undefined ? 0 : (timeMs - lastFrameMs) / 1000;
  lastFrameMs = timeMs;
  const level = quality.level;
  quality = adaptQuality(quality, dt * 1000);
  if (quality.level !== level) applyQuality();

  tick(clock, dt);
  if (skyMode.view) {
    // Nur Uhr, Panels und Himmel; die Weltraumansicht ruht und wird beim Verlassen nachgeführt
    timeControls.update();
    eventList.update(clock.jd);
    syncShareUrl(timeMs);
    skyPanel?.showTime(clock.jd);
    skyMode.view.update(clock.jd);
    skyPanel?.showBodies(clock.jd, skyMode.view.positions);
    skyMode.view.render();
    return;
  }
  // Sandbox: die Sim läuft bis clock.jd; hinkt sie (Schrittdeckel), folgt die Uhr ihr – nichts wird übersprungen
  if (sandbox.active) sandboxControls.setLagging(sandbox.step(clock));
  if (stepTransition(scaleTransition, dt)) applyScale();
  else if (!sandbox.active && rebuildStaleOrbits()) { /* Linien wurden neu verankert */ }
  else if (needsReanchor(orbitAnchor, controls.target.toArray(targetTuple), anchorReferenceRadius())) reanchorOrbitLines();
  updatePositions();
  if (sandbox.active) {
    trails.update(clock.jd, positions, scaleCfg, scaleStamp, orbitAnchor);
  } else {
    if (belt?.points.visible) belt.update(clock.jd, scaleCfg, scaleStamp); // ausgeblendet: keine 5000 Bahnen je Frame; holt danach selbst auf
    // Marker vor der Kamera: sonst hinge sie der Sonde einen Frame nach (bei „1 Stunde/s“ mehrere Kameraabstände)
    updateCraftSystem();
    updateSpacecraft();
  }
  updateSatellites();
  updateOrientations(dt);
  for (const { tail } of cometTails) tail.animate(clock.paused ? 0 : dt); // Strähnen frieren bei Pause ein

  // Reihenfolge: erst Positionen, dann Kamera mitführen, dann Nutzereingaben (OrbitControls)
  cameraController.update(dt);
  controls.enabled = !cameraController.isFlying;
  const focused = cameraController.focused;
  // Fokus: Ringe einbeziehen; Übersicht: knapp außerhalb der Sonne
  controls.minDistance = minZoomDistance(focused ? (focused.extent ?? focused.radius) : sunTarget.radius);
  // Exosystem: Zoomgrenze 4 × Fit von max(Übersicht, Erdbahn), damit Merkur- und Erdbahn im Bild Platz haben
  const zoomRadius = ghosts ? Math.max(overviewRadius, ghosts.extent(scaleCfg)) : overviewRadius;
  controls.maxDistance = MAX_ZOOM_FACTOR * fitDistance(zoomRadius, camera.fov, camera.aspect);
  // Far-Plane folgt der Zoomgrenze (reale Erdbahn im Exosystem liegt weit hinter 1e4)
  const far = Math.max(CAMERA_FAR, 2 * (controls.maxDistance + zoomRadius));
  if (far !== camera.far) {
    camera.far = far;
    camera.updateProjectionMatrix();
  }
  // Während des Flugs nicht: update() würde auf minDistance klemmen und Rest-Damping anwenden
  if (!cameraController.isFlying) controls.update();
  else camera.lookAt(controls.target);

  timeControls.update();
  eventList.update(clock.jd);
  syncShareUrl(timeMs);
  if (sandbox.active) updateSandboxInfo();
  else updateInfoPanel();
  updateMoons();
  updateCraftModel();
  ambient.intensity = focused?.center ? AMBIENT_ORBITER : AMBIENT;
  updateCraftFade();
  updateLabelVisibility();
  postProcessing.render();
  labelRenderer.render(scene, camera);
});
