import * as THREE from 'three';
import { easeInOutCubic, fitDistance, focusDistance } from './cameraMath';

export interface FocusTarget {
  id: string;
  /** Objekt direkt unter der Szene; seine position ist die Weltposition */
  object: THREE.Object3D;
  /** Radius in Szenen-Einheiten; ändert sich mit dem Maßstab */
  radius: number;
  /** Äußerster Radius inkl. Ringe; Standard = radius */
  extent?: number;
  /**
   * Zentralkörper eines Erdorbiters: Die Kamera fliegt senkrecht darüber an (Blick zur Mitte, die Kugel ganz im Bild)
   * und dreht sich im Follow mit dem Ziel um diese Mitte, damit man sieht, worüber es gerade fliegt (ADR 0011, M14.5).
   */
  center?: FocusTarget;
}

export type CameraMode = 'overview' | 'flying' | 'following';

/** Blickrichtung der Übersicht: schräg von oben auf die Ekliptik */
const OVERVIEW_DIRECTION = new THREE.Vector3(0, 0.45, 0.89).normalize();

/**
 * Steuert Kamera und OrbitControls-Target: Flug zu einem Körper, anschließend Mitführen (Follow).
 * Bewusst ohne DOM und ohne OrbitControls-Abhängigkeit → in Node testbar.
 */
export class CameraController {
  mode: CameraMode = 'overview';
  focused: FocusTarget | null = null;

  private elapsed = 0;
  private readonly fromTarget = new THREE.Vector3();
  /**
   * Der Kamera-Offset (Kamera − Target) wird sphärisch interpoliert: Richtung per Slerp, Länge linear.
   * Ein lineares Mischen beider Offsets könnte durch null laufen (Kamera fliegt durch ihr Target).
   */
  private readonly fromDirection = new THREE.Vector3();
  private fromLength = 0;
  private readonly rotation = new THREE.Quaternion();
  private readonly partialRotation = new THREE.Quaternion();
  private readonly lastTargetPosition = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  /** Richtung Zentralkörper → Ziel: beim Flugstart bzw. beim letzten Follow-Schritt (nur mit `center`) */
  private readonly lastRadial = new THREE.Vector3();
  private readonly radial = new THREE.Vector3();
  private readonly corotation = new THREE.Quaternion();
  private static readonly IDENTITY = new THREE.Quaternion();
  private static readonly ORIGIN = new THREE.Vector3();

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    /** Wird in-place verändert (OrbitControls.target) */
    private readonly target: THREE.Vector3,
    /** Radius der Kugel, die in der Übersicht vollständig sichtbar sein soll (ändert sich mit dem Maßstab) */
    private overviewRadius: number,
    private readonly flightSeconds = 1.2,
  ) {}

  get isFlying(): boolean {
    return this.mode === 'flying';
  }

  /** Übersicht ohne Animation (Startansicht) */
  snapToOverview(): void {
    this.focused = null;
    this.mode = 'overview';
    this.target.set(0, 0, 0);
    this.camera.position.copy(this.overviewOffset());
  }

  /** `from`: Richtung Ziel → Kamera nach dem Anflug; ohne sie senkrecht über `center`, sonst bleibt die aktuelle Blickrichtung */
  focus(focusTarget: FocusTarget, from?: THREE.Vector3): void {
    const position = focusTarget.object.position;
    // Aus der aktuellen Blickrichtung anfliegen, damit der Flug möglichst geradlinig ist
    const zenith = focusTarget.center && position.clone().sub(focusTarget.center.object.position);
    if (zenith) this.lastRadial.copy(zenith).normalize();
    const direction = from?.clone() ?? zenith ?? this.camera.position.clone().sub(position);
    if (direction.lengthSq() === 0) direction.copy(OVERVIEW_DIRECTION);
    this.focused = focusTarget;
    this.startFlight(direction.normalize().multiplyScalar(this.approachDistance(focusTarget)));
  }

  overview(): void {
    this.focused = null;
    this.startFlight(this.overviewOffset());
  }

  /** Nach Größenänderung: Übersichtsabstand neu anpassen, Blickrichtung des Nutzers beibehalten */
  refitOverview(): void {
    if (this.mode !== 'overview') return;
    this.offset.subVectors(this.camera.position, this.target);
    if (this.offset.lengthSq() === 0) this.offset.copy(OVERVIEW_DIRECTION);
    this.camera.position.copy(this.target).add(this.offset.normalize().multiplyScalar(this.overviewDistance()));
  }

  /**
   * Nach einem Maßstabswechsel: Bildausschnitt erhalten. Kamera und Target werden gemeinsam um einen Bezugspunkt
   * skaliert (Follow: Körper, Übersicht: Ursprung), damit auch ein gepanntes Target relativ an seinem Platz bleibt.
   * Im Follow ist der Bezugspunkt die Position, an der die Kamera gerade hängt (lastTargetPosition) – nicht die
   * aktuelle Körperposition, die sich z. B. durch einen Datumssprung schon geändert haben kann. Den Sprung zur neuen
   * Position gleicht update() aus. focusRadiusRatio = neuer / alter Radius des fokussierten Körpers.
   * Ein laufender Flug passt sein Ziel selbst an.
   */
  rescale(overviewRadius: number, focusRadiusRatio: number): void {
    const overviewRatio = overviewRadius / this.overviewRadius;
    this.overviewRadius = overviewRadius;
    if (this.mode === 'flying') return;
    const followed = this.mode === 'following' ? this.focused : null;
    const anchor = followed ? this.lastTargetPosition : CameraController.ORIGIN;
    const ratio = followed ? focusRadiusRatio : overviewRatio;
    for (const v of [this.camera.position, this.target]) v.sub(anchor).multiplyScalar(ratio).add(anchor);
  }

  update(dtSeconds: number): void {
    if (this.mode === 'flying') {
      this.elapsed += Math.max(dtSeconds, 0);
      // Ziel-Abstand jedes Frame neu: Der Maßstab (und damit der Radius) kann sich während des Flugs ändern
      const endLength = this.focused ? this.approachDistance(this.focused) : this.overviewDistance();
      const t = easeInOutCubic(this.elapsed / this.flightSeconds);
      // Ziel wird jedes Frame neu gelesen: Planeten bewegen sich während des Flugs weiter
      this.currentGoal(this.goal);
      this.target.lerpVectors(this.fromTarget, this.goal, t);
      this.partialRotation.slerpQuaternions(CameraController.IDENTITY, this.rotation, t);
      this.offset
        .copy(this.fromDirection)
        .applyQuaternion(this.partialRotation)
        .multiplyScalar(THREE.MathUtils.lerp(this.fromLength, endLength, t));
      // Das Ziel läuft während des Flugs weiter: Die Anflugrichtung dreht mit
      if (this.turnSinceLast()) this.offset.applyQuaternion(this.corotation);
      this.camera.position.copy(this.target).add(this.offset);
      if (this.elapsed >= this.flightSeconds) {
        this.mode = this.focused ? 'following' : 'overview';
        this.lastTargetPosition.copy(this.goal);
        if (this.focused?.center) this.lastRadial.copy(this.radial);
      }
    } else if (this.mode === 'following' && this.focused) {
      const delta = this.focused.object.position.clone().sub(this.lastTargetPosition);
      this.camera.position.add(delta);
      this.target.add(delta);
      this.lastTargetPosition.copy(this.focused.object.position);
      // Mitdrehen: Kamera und (gepanntes) Target um das Ziel, Eingaben des Nutzers bleiben relativ zur Senkrechten
      if (this.turnSinceLast()) {
        for (const v of [this.camera.position, this.target]) v.sub(this.lastTargetPosition).applyQuaternion(this.corotation).add(this.lastTargetPosition);
        this.lastRadial.copy(this.radial);
      }
    }
  }

  private startFlight(endOffset: THREE.Vector3): void {
    this.fromTarget.copy(this.target);
    this.offset.subVectors(this.camera.position, this.target);
    this.fromLength = this.offset.length();
    this.fromDirection.copy(this.fromLength > 0 ? this.offset.divideScalar(this.fromLength) : OVERVIEW_DIRECTION);
    // setFromUnitVectors wählt bei exakt entgegengesetzten Richtungen selbst eine Drehachse
    this.rotation.setFromUnitVectors(this.fromDirection, endOffset.clone().normalize());
    this.elapsed = 0;
    this.mode = 'flying';
  }

  /** Drehung von `lastRadial` zur jetzigen Senkrechten in `corotation`; `false` ohne Zentralkörper */
  private turnSinceLast(): boolean {
    const center = this.focused?.center;
    if (!center) return false;
    this.radial.subVectors(this.focused!.object.position, center.object.position).normalize();
    this.corotation.setFromUnitVectors(this.lastRadial, this.radial);
    return true;
  }

  private currentGoal(out: THREE.Vector3): THREE.Vector3 {
    return this.focused ? out.copy(this.focused.object.position) : out.set(0, 0, 0);
  }

  /** Abstand Kamera–Ziel nach dem Anflug; mit `center` so, dass dessen Kugel ganz ins Bild passt */
  private approachDistance({ object, radius, center }: FocusTarget): number {
    if (!center) return focusDistance(radius);
    const fromCenter = fitDistance(center.radius, this.camera.fov, this.camera.aspect);
    return Math.max(fromCenter - object.position.distanceTo(center.object.position), focusDistance(radius));
  }

  private overviewDistance(): number {
    return fitDistance(this.overviewRadius, this.camera.fov, this.camera.aspect);
  }

  private overviewOffset(): THREE.Vector3 {
    return OVERVIEW_DIRECTION.clone().multiplyScalar(this.overviewDistance());
  }
}
