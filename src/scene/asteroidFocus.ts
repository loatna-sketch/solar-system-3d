import type * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import type { BodyData } from '../data/bodies';
import { asteroidId, asteroidRadiusKm, beltOrbit, type BeltData } from '../sim/belt';
import { BELT_COLOR } from './belt';
import { createBody, createOrbitLine } from './createBody';
import type { TextureSource } from './textures';

/** Id des einen wiederverwendeten Fokusobjekts in der Szene (nicht die Asteroiden-ID der Suche) */
export const ASTEROID_FOCUS_ID = 'asteroid-focus';

export interface AsteroidFocus {
  /** Wie ein Zwergplanet: `radiusKm` und `orbit` werden bei jeder Auswahl überschrieben (kein `parent`) */
  data: BodyData;
  root: THREE.Group;
  sphere: THREE.Mesh;
  line: THREE.LineLoop;
  label: HTMLElement;
  /** Asteroid-Nummer des aktuellen Fokus oder `null` (dann sind Kugel, Label und Linie verborgen) */
  num: number | null;
  /** Fokusobjekt auf Asteroid `i` (Index in `belt`) umstellen und sichtbar machen; Kugel, Label und Linie werden wiederverwendet */
  show(belt: BeltData, i: number): void;
  hide(): void;
}

/** Label mit „≈“: der Radius ist aus H geschätzt (p = 0,15), nicht gemessen */
export function asteroidLabel(num: number, name: string, radiusKm: number): string {
  return `${name ? `${num} ${name}` : num} · R ≈ ${Math.round(radiusKm)} km`;
}

/** Erzeugt Kugel, Label und (leere) Bahnlinie genau einmal; verborgen bis `show` */
export function createAsteroidFocus(textures: TextureSource): AsteroidFocus {
  const data: BodyData = {
    id: ASTEROID_FOCUS_ID,
    name: '',
    type: 'dwarf',
    radiusKm: 0,
    color: BELT_COLOR,
    pole: { ra: 0, dec: 90 },
    rotation: { w0: 0, rate: 0 },
  };
  const { root, sphere } = createBody(data, textures);
  const label = root.children.find((c): c is CSS2DObject => c instanceof CSS2DObject)!.element;
  const line = createOrbitLine([]);
  const focus: AsteroidFocus = {
    data,
    root,
    sphere,
    line,
    label,
    num: null,
    show(belt, i) {
      focus.num = belt.num[i];
      data.name = belt.name[i];
      data.radiusKm = asteroidRadiusKm(belt.H[i]);
      data.orbit = beltOrbit(belt, i);
      label.textContent = asteroidLabel(belt.num[i], belt.name[i], data.radiusKm);
      label.dataset.id = asteroidId(belt.num[i]);
      root.visible = true;
      line.visible = true;
    },
    hide() {
      focus.num = null;
      data.radiusKm = 0;
      root.visible = false;
      line.visible = false;
    },
  };
  label.dataset.id = ASTEROID_FOCUS_ID;
  focus.hide();
  return focus;
}
