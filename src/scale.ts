import { AU_KM, type Vec3 } from './sim/kepler';

/**
 * Abbildung physikalischer Größen (km, AU) auf Szenen-Einheiten.
 * Die Simulation rechnet immer physikalisch; nur dieses Modul kennt den Darstellungsmaßstab.
 * Komprimiert: Potenzgesetz staucht die Dynamik (Sonne/Merkur ≈ 285:1 → ≈ 10:1, Neptun/Merkur-Abstand ≈ 78:1 → ≈ 9:1).
 */
export interface ScaleConfig {
  radiusFactor: number;
  radiusExponent: number;
  distanceFactor: number;
  distanceExponent: number;
  /** Mondabstand in Elternradien: d_Szene = R_p,Szene · (d/R_p)^p (ADR 0003) */
  moonDistanceExponent: number;
  /** Mondradius relativ zum Elternradius: r_Szene = R_p,Szene · (r/R_p)^q */
  moonRadiusExponent: number;
  /** Jenseits der Mondbahn um die Erde wächst der Szenenabstand nur noch mit (d/L)^q (ADR 0011, L2); real 1 */
  farDistanceExponent: number;
}

export const COMPRESSED: ScaleConfig = {
  radiusFactor: 0.01,
  radiusExponent: 0.4,
  distanceFactor: 8,
  distanceExponent: 0.5,
  moonDistanceExponent: 0.5,
  moonRadiusExponent: 0.5,
  farDistanceExponent: 0.15,
};

export { AU_KM };

/**
 * Realer Maßstab: linear, Radien und Abstände in derselben Einheit.
 * 1 AU bleibt wie im komprimierten Maßstab bei distanceFactor → Übersicht ändert sich nur moderat.
 */
export const REAL: ScaleConfig = {
  radiusFactor: COMPRESSED.distanceFactor / AU_KM,
  radiusExponent: 1,
  distanceFactor: COMPRESSED.distanceFactor,
  distanceExponent: 1,
  moonDistanceExponent: 1,
  moonRadiusExponent: 1,
  farDistanceExponent: 1,
};

/** a von Neptun (AU): Der äußerste Planet eines Exosystems liegt im Szenenmaßstab dort, wo im Sonnensystem Neptun liegt (ADR 0006) */
export const NEPTUNE_AU = 30.069923;

/** Längeneinheit λ eines Systems: a_außen / a_Neptun (Sonnensystem: 1) */
export function systemLambda(outerAu: number): number {
  return outerAu / NEPTUNE_AU;
}

/** λ aus den Körpern eines Exosystems (äußerste große Halbachse) */
export function systemLambdaOf(bodies: readonly { orbit?: { a: [number, number] } }[]): number {
  return systemLambda(Math.max(...bodies.map((b) => b.orbit?.a[0] ?? 0)));
}

/**
 * Maßstabspaar eines Systems mit Längeneinheit λ (ADR 0006): komprimiert distanceFactor 8·λ^−0,5 (Radien unverändert),
 * real distanceFactor 8/λ und radiusFactor 8/(λ·AU_KM). Für λ = 1 exakt `COMPRESSED`/`REAL`.
 */
export function systemScales(lambda: number): { compressed: ScaleConfig; real: ScaleConfig } {
  return {
    compressed: { ...COMPRESSED, distanceFactor: COMPRESSED.distanceFactor * lambda ** -0.5 },
    real: { ...REAL, distanceFactor: COMPRESSED.distanceFactor / lambda, radiusFactor: COMPRESSED.distanceFactor / (lambda * AU_KM) },
  };
}

/**
 * Überblendung zweier Maßstäbe im Log-Raum: Faktor geometrisch, Exponent linear.
 * Ergebnis ist wieder ein Potenzgesetz; t = 0 → a, t = 1 → b (exakt).
 * Ein Übergang wirkt so über mehrere Größenordnungen gleichmäßig.
 */
export function blendScale(a: ScaleConfig, b: ScaleConfig, t: number): ScaleConfig {
  const geo = (x: number, y: number) => x ** (1 - t) * y ** t;
  const lin = (x: number, y: number) => x + (y - x) * t;
  return {
    radiusFactor: geo(a.radiusFactor, b.radiusFactor),
    radiusExponent: lin(a.radiusExponent, b.radiusExponent),
    distanceFactor: geo(a.distanceFactor, b.distanceFactor),
    distanceExponent: lin(a.distanceExponent, b.distanceExponent),
    moonDistanceExponent: lin(a.moonDistanceExponent, b.moonDistanceExponent),
    moonRadiusExponent: lin(a.moonRadiusExponent, b.moonRadiusExponent),
    farDistanceExponent: lin(a.farDistanceExponent, b.farDistanceExponent),
  };
}

export function sceneRadius(radiusKm: number, cfg: ScaleConfig = COMPRESSED): number {
  return cfg.radiusFactor * Math.pow(radiusKm, cfg.radiusExponent);
}

export function sceneDistance(distanceAu: number, cfg: ScaleConfig = COMPRESSED): number {
  return cfg.distanceFactor * Math.pow(distanceAu, cfg.distanceExponent);
}

/**
 * Heliozentrisch-ekliptikale Position (AU, z = Nord) → Szenenkoordinaten (Three.js, y = oben).
 * Achsen: (x, y, z)_ekl → (x, z, −y)_Szene (echte Drehung, keine Spiegelung).
 * Nur der Abstand zur Sonne wird komprimiert, die Richtung bleibt exakt.
 */
export function toScene([x, y, z]: Vec3, cfg: ScaleConfig = COMPRESSED, out: Vec3 = [0, 0, 0]): Vec3 {
  const r = Math.hypot(x, y, z);
  if (r === 0) {
    out[0] = out[1] = out[2] = 0;
    return out;
  }
  const k = sceneDistance(r, cfg) / r;
  out[0] = x * k;
  out[1] = z * k;
  out[2] = -y * k;
  return out;
}

/** Richtungsvektor ekliptikal → Szene: nur der Achsentausch (x, y, z) → (x, z, −y), keine Kompression */
export function toSceneDirection([x, y, z]: Vec3): Vec3 {
  return [x, z, -y];
}

/** Ringradius in Körperradien nach Mondgesetz: (ringKm/R)^p (real: ringKm/R) */
export function ringRadiusInBodyRadii(ringKm: number, bodyRadiusKm: number, cfg: ScaleConfig = COMPRESSED): number {
  return Math.pow(ringKm / bodyRadiusKm, cfg.moonDistanceExponent);
}

/** Ringradius in Szenen-Einheiten: Ringe folgen dem Mondgesetz, damit Monde nicht in sie hineinfallen (ADR 0003) */
export function sceneRingRadius(ringKm: number, bodyRadiusKm: number, cfg: ScaleConfig = COMPRESSED): number {
  return sceneRadius(bodyRadiusKm, cfg) * ringRadiusInBodyRadii(ringKm, bodyRadiusKm, cfg);
}

/** Abstand eines Mondes vom Elternkörper in Szenen-Einheiten (Abstand in AU, Elternradius in km) */
export function sceneMoonDistance(distanceAu: number, parentRadiusKm: number, cfg: ScaleConfig = COMPRESSED): number {
  return sceneRadius(parentRadiusKm, cfg) * Math.pow((distanceAu * AU_KM) / parentRadiusKm, cfg.moonDistanceExponent);
}

/** Mondradius in Szenen-Einheiten */
export function sceneMoonRadius(moonRadiusKm: number, parentRadiusKm: number, cfg: ScaleConfig = COMPRESSED): number {
  return sceneRadius(parentRadiusKm, cfg) * Math.pow(moonRadiusKm / parentRadiusKm, cfg.moonRadiusExponent);
}

/**
 * Mond relativ zum Elternkörper (ekliptikal, AU) → Versatz in Szenen-Einheiten (Szenenachsen).
 * Nur der Abstand wird komprimiert, die Richtung bleibt exakt.
 */
export function sceneMoonOffset([x, y, z]: Vec3, parentRadiusKm: number, cfg: ScaleConfig = COMPRESSED, out: Vec3 = [0, 0, 0]): Vec3 {
  const r = Math.hypot(x, y, z);
  const k = r === 0 ? 0 : sceneMoonDistance(r, parentRadiusKm, cfg) / r;
  out[0] = x * k;
  out[1] = z * k;
  out[2] = 0 - y * k; // 0 − … statt −…: kein −0
  return out;
}

export const EARTH_RADIUS_KM = 6371;
/** L: Mond-Apogäum; bis hier gilt um die Erde das Mondgesetz */
export const LUNAR_APOGEE_KM = 405_500;

/**
 * Abstand eines Erdsatelliten von der Erdmitte in Szenen-Einheiten (Abstand in AU; ADR 0011):
 * bis zum Mond-Apogäum das Mondgesetz, darüber stärker gestaucht, damit L2 knapp hinter dem Mond liegt. Real exakt linear.
 */
export function sceneEarthDistance(distanceAu: number, cfg: ScaleConfig = COMPRESSED): number {
  const km = distanceAu * AU_KM;
  if (km <= LUNAR_APOGEE_KM) return sceneMoonDistance(distanceAu, EARTH_RADIUS_KM, cfg);
  return sceneMoonDistance(LUNAR_APOGEE_KM / AU_KM, EARTH_RADIUS_KM, cfg) * Math.pow(km / LUNAR_APOGEE_KM, cfg.farDistanceExponent);
}

/** Erdsatellit relativ zur Erde (ekliptikal, AU) → Versatz in Szenen-Einheiten (Szenenachsen), Richtung exakt */
export function sceneEarthOffset([x, y, z]: Vec3, cfg: ScaleConfig = COMPRESSED, out: Vec3 = [0, 0, 0]): Vec3 {
  const r = Math.hypot(x, y, z);
  const k = r === 0 ? 0 : sceneEarthDistance(r, cfg) / r;
  out[0] = x * k;
  out[1] = z * k;
  out[2] = 0 - y * k;
  return out;
}

/** Äußerster Radius eines Körpers in Szenen-Einheiten: Ringe, sonst Körperradius (für Zoomgrenze und Abstände) */
export function sceneExtent(body: { radiusKm: number; rings?: { outerKm: number } }, cfg: ScaleConfig = COMPRESSED): number {
  return body.rings ? sceneRingRadius(body.rings.outerKm, body.radiusKm, cfg) : sceneRadius(body.radiusKm, cfg);
}

/**
 * Übersichtsradius (Aphel + Körperradius des äußersten Körpers): nur Planeten.
 * Zwergplaneten (Eris: Aphel ≈ 98 AU) würden den Übersichts-Fit sprengen; sie sind über den Zoom (4 × Fit) erreichbar.
 */
export function overviewRadius(
  bodies: { type: string; radiusKm: number; orbit?: { a: [number, number]; e: [number, number] } }[],
  cfg: ScaleConfig = COMPRESSED,
): number {
  let max = 0;
  for (const b of bodies) {
    if (b.type !== 'planet' || !b.orbit) continue;
    const aphelion = b.orbit.a[0] * (1 + b.orbit.e[0]);
    max = Math.max(max, sceneDistance(aphelion, cfg) + sceneRadius(b.radiusKm, cfg));
  }
  return max;
}
