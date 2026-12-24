import * as THREE from 'three';

/** Maximale Zeigerbewegung zwischen pointerdown und pointerup, die noch als Klick (nicht Drehen) gilt (Maus/Stift) */
export const CLICK_TOLERANCE_PX = 5;
/** Dasselbe für Touch (Finger zittern, ADR 0004) */
export const TOUCH_CLICK_TOLERANCE_PX = 10;
/** Abstand Klick → projizierter Körpermittelpunkt, bis zu dem ein Körper getroffen gilt */
export const PICK_RADIUS_PX = 8;
export const PICK_RADIUS_COARSE_PX = 24;

export function isClick(down: { x: number; y: number }, up: { x: number; y: number }, pointerType?: string): boolean {
  const tolerance = pointerType === 'touch' ? TOUCH_CLICK_TOLERANCE_PX : CLICK_TOLERANCE_PX;
  return Math.hypot(up.x - down.x, up.y - down.y) < tolerance;
}

export interface ScreenLabel {
  id: string;
  /** Mittelpunkt und Größe in px (Canvas-Koordinaten) */
  x: number;
  y: number;
  w: number;
  h: number;
  /** kleiner = wichtiger */
  priority: number;
  /** `false`: nicht wählbar (Standard wahr) */
  pickable?: boolean;
}

export interface ScreenBody {
  id: string;
  x: number;
  y: number;
  pickable?: boolean;
}

/**
 * Hit-Test eines Klicks (ADR 0004): (1) sichtbares Labelrechteck, bei mehreren das mit höchster Priorität,
 * (2) Raycast, (3) nächster Körpermittelpunkt innerhalb `radiusPx`. Übergeben werden nur sichtbare Labels/Körper; nicht wählbare (`pickable: false`) werden nie getroffen.
 */
export function pickScreen(
  point: { x: number; y: number },
  labels: readonly ScreenLabel[],
  raycast: () => string | null,
  bodies: readonly ScreenBody[],
  radiusPx: number,
): string | null {
  let label: ScreenLabel | null = null;
  for (const l of labels) {
    if (l.pickable !== false && Math.abs(point.x - l.x) <= l.w / 2 && Math.abs(point.y - l.y) <= l.h / 2 && (!label || l.priority < label.priority)) label = l;
  }
  if (label) return label.id;
  const hit = raycast();
  if (hit) return hit;
  let best: string | null = null;
  let bestDist = Infinity;
  for (const b of bodies) {
    const d = Math.hypot(point.x - b.x, point.y - b.y);
    if (b.pickable !== false && d <= radiusPx && d < bestDist) {
      best = b.id;
      bestDist = d;
    }
  }
  return best;
}

/**
 * Erkennt Klicks auf `dom`: wenig Bewegung zwischen pointerdown und pointerup, nur ein Zeiger beteiligt
 * (Pinch-Zoom mit zwei Fingern ist kein Klick). Drags (OrbitControls) werden ignoriert.
 */
export function onPointerClick(dom: HTMLElement, handler: (e: PointerEvent) => void): void {
  const active = new Set<number>();
  let down: { x: number; y: number; type: string } | null = null;
  let multiTouch = false;

  dom.addEventListener('pointerdown', (e) => {
    active.add(e.pointerId);
    if (active.size > 1) multiTouch = true;
    if (e.isPrimary) {
      down = { x: e.clientX, y: e.clientY, type: e.pointerType };
      multiTouch = active.size > 1;
    }
  });
  const release = (e: PointerEvent) => {
    active.delete(e.pointerId);
    const start = down;
    if (e.isPrimary) down = null;
    if (e.type !== 'pointerup' || !e.isPrimary || !start || multiTouch) return;
    if (isClick(start, { x: e.clientX, y: e.clientY }, start.type)) handler(e);
  };
  dom.addEventListener('pointerup', release);
  dom.addEventListener('pointercancel', release);
}

/**
 * Unsichtbare Materialien (z. B. Ringe vor dem Laden der Textur) sind nicht pickbar (ADR 0004),
 * ebenso wenig Objekte, die selbst oder über einen Vorfahren verborgen sind (ADR 0010; der Raycaster beachtet `visible` nicht).
 */
export function isPickable(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  const material = (object as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
  if (!material) return true;
  return Array.isArray(material) ? material.some((m) => m.visible) : material.visible;
}

/** Raycast auf die pickbaren Meshes an Bildschirmposition (clientX/Y) → mesh.name oder null */
export function createRaycastPick(
  dom: HTMLElement,
  camera: THREE.Camera,
  objects: THREE.Object3D[],
): (clientX: number, clientY: number) => string | null {
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  return (clientX, clientY) => {
    const rect = dom.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObjects(objects.filter(isPickable), false)[0]?.object.name ?? null;
  };
}
