import raw from './bodies.json';
import cometsRaw from './comets.json';
import { cometOrbit } from '../sim/comet';

export type BodyType = 'star' | 'planet' | 'dwarf' | 'comet' | 'moon';

/** [Wert zur Epoche J2000, Änderung pro julianischem Jahrhundert] */
export type ElementWithRate = [number, number];

/**
 * Kepler-Bahnelemente nach JPL "Approximate Positions of the Planets", Tabelle 1 (gültig 1800–2050).
 * Zwergplaneten: Mittelelemente aus Horizons-Fit (scripts/fetch-elements.mjs, gültig 1900–2050, ADR 0003).
 * Monde (`parent` gesetzt): derselbe Fit, aber planetozentrisch (Zentrum = Elternkörper, AU); Dysnomia nur 2000–2030.
 * Bezugssystem: Ekliptik und Äquinoktium J2000. Winkel in Grad, a in AU.
 */
export interface OrbitalElements {
  /** Große Halbachse */
  a: ElementWithRate;
  /** Exzentrizität */
  e: ElementWithRate;
  /** Inklination */
  I: ElementWithRate;
  /** Mittlere Länge */
  L: ElementWithRate;
  /** Länge des Perihels ϖ */
  longPeri: ElementWithRate;
  /** Länge des aufsteigenden Knotens Ω */
  longNode: ElementWithRate;
  /**
   * Optionaler Resonanz-Term (Mimas–Tethys; bei Hyperion brachte er nichts: Amplitude 0,15°): L += amp · sin(2π · Jahre seit J2000 / periodYears + phase).
   * Winkel in Grad.
   */
  libration?: { amp: number; periodYears: number; phase: number };
}

/** Nordpol-Richtung nach IAU (WGCCRE), ICRF/J2000, in Grad */
export interface PoleOrientation {
  ra: number;
  dec: number;
}

/**
 * Nullmeridian nach IAU: W = w0 + rate · d (Grad, d = Tage seit J2000).
 * rate < 0 = rückläufige Rotation (Venus, Uranus); der IAU-Nordpol liegt immer auf der Nordseite der invariablen Ebene.
 */
export interface RotationModel {
  w0: number;
  rate: number;
}

export interface RingData {
  innerKm: number;
  outerKm: number;
  /** Radialer Streifen (u = innen → außen) mit Alphakanal */
  texture: string;
}

export interface BodyData {
  id: string;
  /** Anzeigename (deutsch) */
  name: string;
  type: BodyType;
  /** Mittlerer Radius in km */
  radiusKm: number;
  /** Grundfarbe, solange die Textur lädt oder falls sie fehlt */
  color: string;
  /** Dateiname in public/textures/ (equirektangular, Länge 0° in der Bildmitte); fehlt = nur Grundfarbe */
  texture?: string;
  /** Graustufen-Mosaik: Material wird mit der auf Luma 1 normierten Grundfarbe getönt (ADR 0004, M7.2) */
  tintTexture?: boolean;
  pole: PoleOrientation;
  rotation: RotationModel;
  rings?: RingData;
  /**
   * `rotation` ist keine belegte Periode, sondern ein Platzhalter für die Anzeige (Rate = mittlere Bewegung, ADR 0003):
   * `unknown` = im Repo keine belegte Periode, kein Sterntag, `chaotic` = keine feste Periode (Hyperion, Nix, Hydra).
   */
  spin?: 'unknown' | 'chaotic';
  /** Quelle (Zitat und URL) für die Rotation ungebundener Monde (M15.5): Periode in `rotation` oder `chaotic` */
  spinSource?: string;
  /** Gebundene Rotation (Monde, M6.6): `rotation` folgt der Bahn, die Anzeige deckelt die Drehgeschwindigkeit nicht */
  synchronous?: boolean;
  /** Nur Monde: id des Elternkörpers (Planet oder Zwergplanet; der hat selbst keinen `parent`) */
  parent?: string;
  /**
   * Nur Mond der Erde und Charon: Masse Mond / Elternkörper. Die Bahn des Elternkörpers ist das System-Baryzentrum;
   * Elternkörper = Baryzentrum − μ/(1+μ)·r_Mond (sim/system.ts).
   */
  massRatio?: number;
  /** Nur Erdmond (ADR 0007, M10.5): Position aus der Mondtheorie (sim/moon.ts, Meeus 47) statt aus der Fit-Ellipse; die Bahnlinie bleibt die Mittelellipse */
  lunarTheory?: true;
  /**
   * GM des Systems (inkl. Monde; Sonne: nur die Sonne) in km³/s² (JPL DE440 / SSD Planetary Physical Parameters), nur Sonne, Planeten und Zwergplaneten (ADR 0005, M8.5).
   * Quelle: Planeten und Sonne DE440; Pluto-System, Ceres, Eris nach SSD; Haumea (267) und Makemake (207) sind unsicher (± einige %).
   */
  gm?: number;
  /** Nur Kometen (ADR 0007): Perihelzeit (JD), Schweiflänge bei 1 AU (AU), Bezeichnung */
  comet?: { tpJd: number; tailAu1: number; designation: string };
  /** Heliozentrische Bahn (Monde: relativ zum Elternkörper); fehlt bei der Sonne */
  orbit?: OrbitalElements;
}

export const bodies = raw as BodyData[];

/** Komet: oskulierende Ellipse zum Perihel einer Referenz-Erscheinung (ADR 0007, `scripts/fetch-comets.mjs`); Winkel in Grad, q in AU */
export interface CometData {
  id: string;
  name: string;
  designation: string;
  q: number;
  e: number;
  i: number;
  node: number;
  peri: number;
  tpJd: number;
  epochJd: number;
  radiusKm: number;
  /** Schweiflänge bei 1 AU Sonnenabstand (AU) */
  tailAu1: number;
  source: string;
}

export const comets = cometsRaw as CometData[];

/** Kometen als Szenenkörper (ADR 0007, M10.4): Kern, ohne Textur, Pol = Ekliptik-Nordpol, keine Rotation, feste Bahn zum Referenz-Perihel */
export function cometToBody(c: CometData): BodyData {
  return {
    id: c.id,
    name: c.name,
    type: 'comet',
    radiusKm: c.radiusKm,
    color: '#cfd8e0',
    pole: { ra: 270, dec: 66.5607 },
    rotation: { w0: 0, rate: 0 },
    comet: { tpJd: c.tpJd, tailAu1: c.tailAu1, designation: c.designation },
    orbit: cometOrbit(c),
  };
}
