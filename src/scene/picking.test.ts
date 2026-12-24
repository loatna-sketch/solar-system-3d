import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CLICK_TOLERANCE_PX, TOUCH_CLICK_TOLERANCE_PX, isClick, isPickable, onPointerClick, pickScreen, type ScreenBody, type ScreenLabel } from './picking';

describe('isClick je Zeigertyp', () => {
  it('Touch toleriert 10 px, Maus/Stift 5 px', () => {
    const d = { x: 100, y: 100 };
    expect(isClick(d, { x: 107, y: 100 }, 'touch')).toBe(true);
    expect(isClick(d, { x: 100 + TOUCH_CLICK_TOLERANCE_PX, y: 100 }, 'touch')).toBe(false);
    expect(isClick(d, { x: 107, y: 100 }, 'mouse')).toBe(false);
    expect(isClick(d, { x: 107, y: 100 }, 'pen')).toBe(false);
    expect(isClick(d, { x: 104, y: 100 }, 'mouse')).toBe(true);
  });
});

describe('onPointerClick mit Touch', () => {
  it('7 px Bewegung ist per Touch ein Klick, per Maus ein Drag', () => {
    for (const [pointerType, expected] of [['touch', 1], ['mouse', 0]] as const) {
      const target = new EventTarget();
      let clicks = 0;
      onPointerClick(target as unknown as HTMLElement, () => clicks++);
      const fire = (type: string, x: number) =>
        target.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, isPrimary: true, pointerType, clientX: x, clientY: 0 }));
      fire('pointerdown', 100);
      fire('pointerup', 107);
      expect(clicks).toBe(expected);
    }
  });
});

describe('isClick', () => {
  it('wertet kleine Bewegungen als Klick, Drags nicht', () => {
    expect(isClick({ x: 100, y: 100 }, { x: 102, y: 101 })).toBe(true);
    expect(isClick({ x: 100, y: 100 }, { x: 100 + CLICK_TOLERANCE_PX, y: 100 })).toBe(false);
    expect(isClick({ x: 100, y: 100 }, { x: 160, y: 140 })).toBe(false);
  });
});

/** Minimaler EventTarget-Ersatz (Vitest läuft ohne DOM) */
function fakeElement() {
  const target = new EventTarget();
  const fire = (type: string, pointerId: number, isPrimary: boolean, x = 100, y = 100) =>
    target.dispatchEvent(Object.assign(new Event(type), { pointerId, isPrimary, clientX: x, clientY: y }));
  return { el: target as unknown as HTMLElement, fire };
}

describe('onPointerClick', () => {
  it('meldet einen einfachen Klick', () => {
    const { el, fire } = fakeElement();
    let clicks = 0;
    onPointerClick(el, () => clicks++);
    fire('pointerdown', 1, true);
    fire('pointerup', 1, true, 101, 100);
    expect(clicks).toBe(1);
  });

  it('ignoriert Drags, Pinch mit zweitem Finger und abgebrochene Gesten', () => {
    const { el, fire } = fakeElement();
    let clicks = 0;
    onPointerClick(el, () => clicks++);
    fire('pointerdown', 1, true);
    fire('pointerup', 1, true, 150, 100); // Drag
    fire('pointerdown', 1, true);
    fire('pointerdown', 2, false); // zweiter Finger → Pinch
    fire('pointerup', 2, false, 180, 100);
    fire('pointerup', 1, true); // erster Finger blieb still
    fire('pointerdown', 1, true);
    fire('pointercancel', 1, true);
    expect(clicks).toBe(0);
  });

  it('meldet nach einer Pinch-Geste wieder normale Klicks', () => {
    const { el, fire } = fakeElement();
    let clicks = 0;
    onPointerClick(el, () => clicks++);
    fire('pointerdown', 1, true);
    fire('pointerdown', 2, false);
    fire('pointerup', 2, false);
    fire('pointerup', 1, true);
    fire('pointerdown', 3, true);
    fire('pointerup', 3, true);
    expect(clicks).toBe(1);
  });
});

describe('isPickable', () => {
  it('unsichtbarer Ring wird nicht getroffen, sichtbarer schon', () => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(1, 2, 16), new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
    ring.rotateX(-Math.PI / 2);
    ring.updateMatrixWorld();
    const ray = new THREE.Raycaster(new THREE.Vector3(1.5, 5, 0), new THREE.Vector3(0, -1, 0));
    expect(ray.intersectObjects([ring].filter(isPickable), false)).toHaveLength(0);
    ring.material.visible = true;
    expect(ray.intersectObjects([ring].filter(isPickable), false)).toHaveLength(1);
  });

  it('Objekte ohne Material gelten als pickbar', () => {
    expect(isPickable(new THREE.Object3D())).toBe(true);
  });
});

describe('isPickable und Sichtbarkeit (ADR 0010)', () => {
  it('unsichtbar selbst oder über einen Vorfahren → nicht pickbar', () => {
    const root = new THREE.Group();
    const pivot = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    root.add(pivot);
    pivot.add(mesh);
    expect(isPickable(mesh)).toBe(true);
    for (const o of [mesh, pivot, root]) {
      o.visible = false;
      expect(isPickable(mesh)).toBe(false);
      o.visible = true;
    }
  });
});

describe('pickScreen', () => {
  const label = (id: string, x: number, y: number, priority = 1): ScreenLabel => ({ id, x, y, w: 60, h: 20, priority });
  const body = (id: string, x: number, y: number): ScreenBody => ({ id, x, y });
  const never = () => null;

  it('Label schlägt Raycast-Treffer', () => {
    expect(pickScreen({ x: 105, y: 102 }, [label('earth', 100, 100)], () => 'sun', [], 8)).toBe('earth');
  });

  it('Label höherer Priorität gewinnt bei Überlappung', () => {
    const labels = [label('moon', 100, 100, 4e7), label('jupiter', 110, 100, 1e7)];
    expect(pickScreen({ x: 105, y: 100 }, labels, never, [], 8)).toBe('jupiter');
  });

  it('Klick knapp außerhalb des Labelrechtecks trifft es nicht', () => {
    expect(pickScreen({ x: 131, y: 100 }, [label('earth', 100, 100)], never, [], 8)).toBeNull();
    expect(pickScreen({ x: 130, y: 100 }, [label('earth', 100, 100)], never, [], 8)).toBe('earth');
  });

  it('ohne Label gewinnt der Raycast vor der Bildschirm-Toleranz', () => {
    expect(pickScreen({ x: 0, y: 0 }, [], () => 'mars', [body('venus', 2, 0)], 24)).toBe('mars');
  });

  it('Toleranz 24 px greift bei 20 px und verfehlt bei 30 px', () => {
    const bodies = [body('ceres', 120, 100)];
    expect(pickScreen({ x: 100, y: 100 }, [], never, bodies, 24)).toBe('ceres');
    expect(pickScreen({ x: 90, y: 100 }, [], never, bodies, 24)).toBeNull(); // 30 px
    expect(pickScreen({ x: 100, y: 100 }, [], never, bodies, 8)).toBeNull(); // 20 px, Maus
  });

  it('nächster Körper gewinnt', () => {
    const bodies = [body('a', 110, 100), body('b', 104, 100), body('c', 100, 118)];
    expect(pickScreen({ x: 100, y: 100 }, [], never, bodies, 24)).toBe('b');
  });

  it('nicht übergebene (verborgene/hinter der Kamera liegende) Körper und Labels werden nie getroffen', () => {
    expect(pickScreen({ x: 100, y: 100 }, [], never, [], 24)).toBeNull();
  });
  it('`pickable: false` wird nie getroffen und verdeckt keinen anderen Treffer (ADR 0011)', () => {
    const off = { id: 'jwst', x: 100, y: 100, w: 60, h: 20, priority: 0, pickable: false };
    expect(pickScreen({ x: 100, y: 100 }, [off], () => null, [{ id: 'jwst', x: 100, y: 100, pickable: false }], 8)).toBeNull();
    expect(pickScreen({ x: 100, y: 100 }, [off, { ...off, id: 'earth', priority: 1, pickable: true }], () => null, [], 8)).toBe('earth');
  });
});
