import raw from './exoplanets.json';

/** Optionales Feld: fehlt oder `null` = unbekannt (Defaults in sim/exoplanet.ts, ADR 0006) */
type Opt<T> = T | null | undefined;

export interface ExoStar {
  radiusSun: number;
  massSun: number;
  teffK: number;
  luminositySun?: Opt<number>;
}

export interface ExoPlanet {
  id: string;
  name: string;
  periodDays: number;
  /** Transit- bzw. Konjunktionsmitte (BJD_TDB, als JD behandelt) */
  t0Bjd?: Opt<number>;
  /** Periastron (BJD_TDB) */
  tPeriBjd?: Opt<number>;
  aAu?: Opt<number>;
  e?: Opt<number>;
  /** Argument des Periastrons ω (Grad) */
  omegaDeg?: Opt<number>;
  /** Inklination zur Himmelsebene (Grad; 90° = Kantenansicht) */
  inclinationDeg?: Opt<number>;
  radiusEarth?: Opt<number>;
  massEarth?: Opt<number>;
  /** Quelle dieses Planeten (Archiv: `pl_refname`) */
  source?: string;
}

export interface ExoSystem {
  id: string;
  name: string;
  distancePc?: Opt<number>;
  /** ICRS-Position des Wirtssterns (Archivspalten `ra`, `dec`, Grad); ohne sie erscheint das System nicht auf der Galaxiekarte (ADR 0008) */
  raDeg?: Opt<number>;
  decDeg?: Opt<number>;
  source: string;
  note?: string;
  star: ExoStar;
  planets: ExoPlanet[];
}

export const exoSystems = raw as ExoSystem[];
