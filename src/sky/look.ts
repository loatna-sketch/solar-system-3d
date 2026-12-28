// Blick vom Boden (ADR 0013, M16.2): Richtung, Bildwinkel, Ziehen/Rad/Pinch. Szene: x = Ost, y = Zenit, z = Süd.
import type { Vec3 } from '../sim/kepler';
import { PHONE_MAX_WIDTH } from '../ui/panels';

const DEG = Math.PI / 180;

export interface Look {
  /** Nord 0°, Ost 90° */
  azimuthDeg: number;
  altitudeDeg: number;
  /** vertikaler Bildwinkel */
  fovDeg: number;
}

// Stellschrauben (Look-Card M16.2)
export const ALTITUDE_MIN_DEG = -10;
export const ALTITUDE_MAX_DEG = 89.9;
export const FOV_MIN_DEG = 5;
export const FOV_MAX_DEG = 100;
export const START_ALTITUDE_DEG = 15;
export const START_FOV_DEG = 60;
export const START_FOV_PORTRAIT_DEG = 75;
/** 1 = der Himmel bleibt in der Bildmitte unter dem Finger */
export const DRAG_SENSITIVITY = 1;
const WHEEL_ZOOM_PER_PIXEL = 0.001;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function clampLook({ azimuthDeg, altitudeDeg, fovDeg }: Look): Look {
  return {
    azimuthDeg: ((azimuthDeg % 360) + 360) % 360,
    altitudeDeg: clamp(altitudeDeg, ALTITUDE_MIN_DEG, ALTITUDE_MAX_DEG),
    fovDeg: clamp(fovDeg, FOV_MIN_DEG, FOV_MAX_DEG),
  };
}

/** Start: nach Süden (Südhalbkugel: Norden), Horizont im unteren Drittel */
export function startLook(latDeg: number, phonePortrait: boolean): Look {
  return { azimuthDeg: latDeg < 0 ? 0 : 180, altitudeDeg: START_ALTITUDE_DEG, fovDeg: phonePortrait ? START_FOV_PORTRAIT_DEG : START_FOV_DEG };
}

/** Blick beim Einschalten und nach „Süden“/„Heimatort“ (M16.12); hochkant am Handy mit größerem Bildwinkel */
export function resetLook(latDeg: number, width: number, height: number): Look {
  return startLook(latDeg, width <= PHONE_MAX_WIDTH && height > width);
}

/** Azimut/Höhe → Einheitsvektor der Szene */
export function directionOf(azimuthDeg: number, altitudeDeg: number): Vec3 {
  const [az, alt] = [azimuthDeg * DEG, altitudeDeg * DEG];
  return [Math.cos(alt) * Math.sin(az), Math.sin(alt), -Math.cos(alt) * Math.cos(az)];
}

/** Dauer der Drehung zu einem Körper (M16.9) */
export const TURN_MS = 600;

/** Blick auf dem Weg von `from` zu (Azimut, Höhe), `t` = 0…1: kürzester Weg, sanft an- und auslaufend; der Bildwinkel bleibt */
export function turnLook(from: Look, azimuthDeg: number, altitudeDeg: number, t: number): Look {
  const s = clamp(t, 0, 1);
  const k = s * s * (3 - 2 * s);
  const delta = ((((azimuthDeg - from.azimuthDeg) % 360) + 540) % 360) - 180;
  return clampLook({ ...from, azimuthDeg: from.azimuthDeg + k * delta, altitudeDeg: from.altitudeDeg + k * (altitudeDeg - from.altitudeDeg) });
}

/** Ziehen um (dx, dy) Pixel: Der Himmel folgt dem Finger. `heightPx` = Höhe des Bildes */
export function dragLook(look: Look, dx: number, dy: number, heightPx: number): Look {
  const degPerPx = (DRAG_SENSITIVITY * 2 * Math.tan((look.fovDeg * DEG) / 2)) / heightPx / DEG;
  // Zum Zenit hin werden die Azimutkreise kleiner; gedeckelt, sonst dreht sich dort alles
  const azimuthScale = 1 / Math.max(0.2, Math.cos(look.altitudeDeg * DEG));
  return clampLook({ ...look, azimuthDeg: look.azimuthDeg - dx * degPerPx * azimuthScale, altitudeDeg: look.altitudeDeg + dy * degPerPx });
}

/** `factor` > 1 = weiter weg (größerer Bildwinkel) */
export function zoomLook(look: Look, factor: number): Look {
  return clampLook({ ...look, fovDeg: look.fovDeg * factor });
}

/** Zeigerereignisse der Himmelsebene: ein Finger/Maus zieht, zwei Finger und das Rad zoomen */
export function attachLook(target: HTMLElement, get: () => Look, set: (look: Look) => void): void {
  const pointers = new Map<number, { x: number; y: number }>();
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  target.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    target.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  target.addEventListener('pointermove', (e) => {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    const before = pointers.size === 2 ? spread() : 0;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) set(dragLook(get(), e.clientX - last.x, e.clientY - last.y, target.clientHeight));
    else if (pointers.size === 2) {
      const after = spread();
      if (before > 0 && after > 0) set(zoomLook(get(), before / after));
    }
  });
  const release = (e: PointerEvent) => pointers.delete(e.pointerId);
  target.addEventListener('pointerup', release);
  target.addEventListener('pointercancel', release);
  target.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const pixels = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaY;
      set(zoomLook(get(), Math.exp(pixels * WHEEL_ZOOM_PER_PIXEL)));
    },
    { passive: false },
  );
}
