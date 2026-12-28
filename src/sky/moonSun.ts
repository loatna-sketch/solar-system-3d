// Sonne und Mond in echter Winkelgröße (ADR 0013, M16.7). Szene: x = Ost, y = Zenit, z = Süd.
import * as THREE from 'three';
import type { BodyData } from '../data/bodies';
import type { Vec3 } from '../sim/kepler';
import { eclipticToEquatorial, orientationEcliptic } from '../sim/rotation';
import { equatorialToHorizon, type Site } from '../sim/sky';

const DEG = Math.PI / 180;

// Stellschrauben (Look-Card M16.7)
export const MIN_DIAMETER_PX = 12;
/** Sonnenlicht auf dem Mond: 1 = Texturfarbe bei senkrechtem Einfall; heller, weil die Karte für den Nachthimmel stumpf wirkt */
const MOON_SUNLIGHT = 1.8;
/** Erdschein auf der Nachtseite des Mondes (linear) */
const MOON_AMBIENT = 0.03;
const SUN_COLOR = '#fff4d6';
/** Durchmesser des Scheins in Scheibendurchmessern, Deckkraft an seiner Mitte */
const GLOW_DIAMETERS = 6;
const GLOW_OPACITY = 0.55;

/** Mond vor Sonne (Finsternis) und beide vor dem Boden (Radius 100) */
export const MOON_DISTANCE = 90;
export const SUN_DISTANCE = 95;

/** Durchmesser auf dem Schirm in CSS-Pixeln, mindestens `MIN_DIAMETER_PX`; `fovDeg` = vertikaler Bildwinkel */
export function discDiameterPx(angularDeg: number, fovDeg: number, heightPx: number): number {
  return Math.max(MIN_DIAMETER_PX, (Math.tan((angularDeg * DEG) / 2) / Math.tan((fovDeg * DEG) / 2)) * heightPx);
}

/** Kugelradius im Abstand `distance` von der Kamera, der in der Bildmitte `diameterPx` groß erscheint */
export function sphereRadius(diameterPx: number, fovDeg: number, heightPx: number, distance: number): number {
  return distance * Math.sin(Math.atan((diameterPx / heightPx) * Math.tan((fovDeg * DEG) / 2)));
}

/** Richtung Mond → Sonne aus den topozentrischen Richtungen (Einheitsvektoren) und Abständen */
export function lightDirection(sun: Vec3, sunDistanceAu: number, moon: Vec3, moonDistanceAu: number): Vec3 {
  const v = sun.map((c, i) => c * sunDistanceAu - moon[i] * moonDistanceAu) as Vec3;
  const length = Math.hypot(...v);
  return v.map((c) => c / length) as Vec3;
}

/** Beleuchteter Anteil der Mondscheibe, wie ihn die beleuchtete Kugel zeigt: (1 + cos Phasenwinkel) / 2 */
export function illuminatedFraction(light: Vec3, moon: Vec3): number {
  return (1 - (light[0] * moon[0] + light[1] * moon[1] + light[2] * moon[2])) / 2;
}

/** IAU-Orientierung in Szenenachsen: lokal X = Nullmeridian, Y = Nordpol, Z = X × Y (UV-Belegung der SphereGeometry) */
export function moonAxes(body: BodyData, jd: number, site: Site): [Vec3, Vec3, Vec3] {
  const toHorizon = equatorialToHorizon(jd, site);
  const { meridian, pole } = orientationEcliptic(body.pole, body.rotation, jd);
  const scene = (v: Vec3): Vec3 => {
    const [x, y, z] = eclipticToEquatorial(v);
    return toHorizon.map((row) => row[0] * x + row[1] * y + row[2] * z) as Vec3;
  };
  const [x, y] = [scene(meridian), scene(pole)];
  return [x, y, [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]];
}

/** Liegt ein Körper (Einheitsvektor, Abstand) hinter der angezeigten Scheibe? */
export function behindDisc(direction: Vec3, distanceAu: number, disc: SkyDisc, radiusRad: number): boolean {
  const cos = direction[0] * disc.direction[0] + direction[1] * disc.direction[1] + direction[2] * disc.direction[2];
  return distanceAu > disc.distanceAu && cos > Math.cos(radiusRad);
}

/** Weißes Licht, linear nach außen auslaufend (ohne Canvas) */
function glowTexture(size = 128): THREE.DataTexture {
  const data = new Uint8Array(4 * size * size).fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      data[4 * (y * size + x) + 3] = Math.round(255 * Math.max(0, 1 - r) ** 2);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Zustand eines Körpers aus der Koordinatenkette, in Szenenachsen */
export interface SkyDisc {
  /** Einheitsvektor zur angezeigten (refraktierten) Position */
  direction: Vec3;
  /** ohne Refraktion, für das Licht: Die Phase entsteht im All, nicht in der Atmosphäre */
  geometric: Vec3;
  distanceAu: number;
  angularDeg: number;
}

export interface MoonAndSun {
  /** Objekte für die Szene; die Lichter wirken nur auf den Mond (alles andere ist unbeleuchtet) */
  objects: THREE.Object3D[];
  set(sun: SkyDisc, moon: SkyDisc, axes: [Vec3, Vec3, Vec3]): void;
  /** Größe und Sichtbarkeit für Bildwinkel und Bildhöhe; liefert die Durchmesser in Pixeln */
  layout(fovDeg: number, heightPx: number): { sun: DiscLayout; moon: DiscLayout };
}

export interface DiscLayout {
  diameterPx: number;
  /** angezeigter Winkelradius in Radiant */
  radiusRad: number;
  /** oberer Rand über dem Horizont */
  visible: boolean;
}

/** `moonMap` ohne Textur (Tests, noch nicht geladen): graue Kugel */
export function createMoonAndSun(moonColor: string): MoonAndSun & { setMoonMap(map: THREE.Texture): void } {
  // unter dem Horizont abschneiden (braucht `renderer.localClippingEnabled`)
  const clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)];
  const moonMaterial = new THREE.MeshLambertMaterial({ color: moonColor, clippingPlanes });
  const moon = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), moonMaterial);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.MeshBasicMaterial({ color: SUN_COLOR, clippingPlanes }));
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(),
      color: SUN_COLOR,
      opacity: GLOW_OPACITY,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      clippingPlanes,
    }),
  );
  // Lambert teilt durch π, daher π als Faktor
  const light = new THREE.DirectionalLight(0xffffff, MOON_SUNLIGHT * Math.PI);
  const ambient = new THREE.AmbientLight(0xffffff, MOON_AMBIENT * Math.PI);

  let state: { sun: SkyDisc; moon: SkyDisc } | undefined;
  const place = (object: THREE.Object3D, disc: SkyDisc, distance: number, fovDeg: number, heightPx: number): DiscLayout => {
    const diameterPx = discDiameterPx(disc.angularDeg, fovDeg, heightPx);
    const radius = sphereRadius(diameterPx, fovDeg, heightPx, distance);
    object.position.set(...disc.direction).multiplyScalar(distance);
    object.scale.setScalar(radius);
    object.visible = object.position.y + radius >= 0;
    return { diameterPx, radiusRad: Math.asin(radius / distance), visible: object.visible };
  };

  return {
    objects: [moon, sun, glow, light, ambient],
    setMoonMap(map) {
      moonMaterial.map = map;
      moonMaterial.color.set(0xffffff);
      moonMaterial.needsUpdate = true;
    },
    set(sunDisc, moonDisc, [x, y, z]) {
      state = { sun: sunDisc, moon: moonDisc };
      moon.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z)));
      light.position.set(...lightDirection(sunDisc.geometric, sunDisc.distanceAu, moonDisc.geometric, moonDisc.distanceAu));
    },
    layout(fovDeg, heightPx) {
      const { sun: s, moon: m } = state!;
      const layout = { sun: place(sun, s, SUN_DISTANCE, fovDeg, heightPx), moon: place(moon, m, MOON_DISTANCE, fovDeg, heightPx) };
      glow.position.copy(sun.position);
      glow.scale.setScalar(2 * sun.scale.x * GLOW_DIAMETERS);
      glow.visible = glow.position.y + glow.scale.x / 2 >= 0; // der Schein bleibt nach Sonnenuntergang noch stehen
      return layout;
    },
  };
}
