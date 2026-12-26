import type { BodyData } from '../data/bodies';
import type { Vec3 } from '../sim/kepler';
import { AU_KM, EARTH_RADIUS_KM } from '../scale';
import type { ExoSystem } from '../data/exoplanets';
import { bodies as solarBodies } from '../data/bodies';
import { formatLightYears, formatSig } from './format';
import { equilibriumTempK, insolationEarth, planetType, resolvePlanets, starLuminositySun, type PlanetType } from '../sim/exoplanet';
import { dateToJd, jdToDate } from '../sim/time';
import { TAIL_MAX_AU, tailLengthAu } from '../sim/comet';
import { el } from './dom';
import { factTextFor } from '../data/facts';
import { MODEL_SPECS } from '../scene/spacecraftModel';
import { orbitPeriodDays, satellitePosition, type ElementSatellite, type Satellite } from '../sim/satellites';
import { C_KM_S } from '../sim/spacecraft';
import { formatFactor } from './format';

export interface InfoRow {
  /** Stabiler Schlüssel (`sun` = Entfernung zur Sonne, für die Handy-Leiste) */
  key: string;
  label: string;
  value: string;
}

/** Daten des Fokus-Asteroiden, die nicht in `BodyData` stehen (Nummer, Name, absolute Helligkeit H) */
export interface AsteroidInfo {
  num: number;
  name: string;
  H: number;
}

/** Raumsonde im Fokus (ADR 0005, M8.3); Zahlen und Begegnungen kommen fertig aus `main.ts` */
export interface CraftInfo {
  id: string;
  name: string;
  startJd: number;
  /** Entfernung zur Sonne und zur Erde (AU) */
  sunAu: number;
  earthAu: number;
  /** Lichtlaufzeit Sonde → Erde (h) */
  lightHours: number;
  /** heliozentrische Geschwindigkeit (km/s) */
  speedKmS: number;
  /** Sprungziele (`jd` = Zeitpunkt des Sprungs); `label` siehe `encounterLabel` */
  encounters: { label: string; jd: number }[];
}

/** Satellit im Fokus (ADR 0011, M14.3, M14.5); Zahlen aus `satelliteInfo` */
export interface SatelliteInfo {
  id: string;
  name: string;
  /** Start (JD) */
  launchJd: number;
  /** Ende der Bahndaten (JD) */
  endJd: number;
  /** Entfernung zur Erdmitte (km) und zur Sonne (AU) */
  earthKm: number;
  sunAu: number;
  kind: 'telescope' | 'station';
  /** Nur Erdorbiter: Höhe über Grund (Perigäum, Apogäum), Umlaufzeit und Bahngeschwindigkeit */
  orbit?: { perigeeKm: number; apogeeKm: number; periodDays: number; speedKmS: number };
}

/** Starttage der Erdorbiter (UTC); ihre Bahndaten beginnen erst danach */
export const LAUNCH_DATES: Readonly<Record<string, string>> = { iss: '1998-11-20', hubble: '1990-04-24', chandra: '1999-07-23', tess: '2018-04-18' };
/** Gravitationsparameter der Erde (km³/s²) */
const MU_EARTH_KM3_S2 = 398_600.4418;

/** `distanceKm` = Abstand zur Erdmitte; Geschwindigkeit nach vis-viva */
function orbitInfo(sat: ElementSatellite, distanceKm: number): SatelliteInfo['orbit'] {
  const aKm = sat.elements.a[0] * AU_KM;
  const e = sat.elements.e[0];
  return {
    perigeeKm: aKm * (1 - e) - EARTH_RADIUS_KM,
    apogeeKm: aKm * (1 + e) - EARTH_RADIUS_KM,
    periodDays: orbitPeriodDays(sat),
    speedKmS: Math.sqrt(MU_EARTH_KM3_S2 * (2 / distanceKm - 1 / aKm)),
  };
}

/** `earthAu`: heliozentrische Erdposition bei jd; `null` außerhalb der Abdeckung */
export function satelliteInfo(sat: Satellite, jd: number, earthAu: Vec3): SatelliteInfo | null {
  const r = satellitePosition(sat, jd);
  if (!r) return null;
  const earthKm = Math.hypot(r[0], r[1], r[2]) * AU_KM;
  const launch = LAUNCH_DATES[sat.id];
  return {
    id: sat.id,
    name: sat.name,
    kind: sat.kind,
    // Spuren beginnen 1 d nach dem Horizons-Beginn = Starttag (ADR 0011)
    launchJd: launch ? dateToJd(new Date(`${launch}T00:00:00Z`)) : sat.startJd - 1,
    endJd: sat.endJd,
    orbit: sat.source === 'elements' ? orbitInfo(sat, earthKm) : undefined,
    earthKm,
    sunAu: Math.hypot(earthAu[0] + r[0], earthAu[1] + r[1], earthAu[2] + r[2]),
  };
}

const MODEL_ROW: InfoRow = { key: 'model', label: '3D-Modell', value: 'NASA (nicht maßstäblich)' };

/** Zeilen eines Erdorbiters; die Höhe ist bei exzentrischen Bahnen eine Spanne */
function orbiterRows(s: SatelliteInfo, o: NonNullable<SatelliteInfo['orbit']>): InfoRow[] {
  const low = formatSig(o.perigeeKm);
  const high = formatSig(o.apogeeKm);
  return [
    { key: 'type', label: 'Typ', value: s.kind === 'station' ? 'Raumstation' : 'Weltraumteleskop' },
    { key: 'start', label: 'Start', value: formatDate(s.launchJd) },
    { key: 'height', label: 'Höhe über Grund', value: low === high ? `${low} km` : `${low}–${high} km` },
    { key: 'period', label: 'Umlaufzeit', value: formatDuration(o.periodDays) },
    { key: 'speed', label: 'Geschwindigkeit', value: `${formatSig(o.speedKmS)} km/s` },
    { key: 'orbit', label: 'Bahn', value: 'mittlere Bahn von 2025/26, Ort nur ungefähr' },
  ];
}

/** Zeilen eines Satelliten: Erdorbiter siehe `orbiterRows`, sonst L2-Teleskop (Gaia ist seit dem Ende der Daten abgeschaltet); mit 3D-Modell der Hinweis (M14.7) */
export function satelliteRows(s: SatelliteInfo): InfoRow[] {
  const model = MODEL_SPECS[s.id] ? [MODEL_ROW] : [];
  if (s.orbit) return [...orbiterRows(s, s.orbit), ...model];
  const rows: InfoRow[] = [
    { key: 'type', label: 'Typ', value: 'Weltraumteleskop' },
    { key: 'start', label: 'Start', value: formatDate(s.launchJd) },
    { key: 'place', label: 'Ort', value: 'Lagrange-Punkt L2' },
    { key: 'earth', label: 'Entfernung Erde', value: `${formatSig(s.earthKm)} km` },
    { key: 'light', label: 'Lichtlaufzeit', value: `${formatSig(s.earthKm / C_KM_S)} s` },
    { key: 'sun', label: 'Entfernung Sonne', value: formatDistance(s.sunAu) },
  ];
  if (s.id === 'gaia') rows.push({ key: 'operation', label: 'Betrieb', value: `bis ${formatDate(s.endJd)}` });
  return [...rows, ...model];
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** „TT.MM.JJJJ“ (UTC) */
export function formatDate(jd: number): string {
  const d = jdToDate(jd);
  return Number.isNaN(d.getTime()) ? '–' : `${pad2(d.getUTCDate())}.${pad2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}

/** Zeilen des Info-Panels einer Sonde: Typ, Start, Entfernung Sonne, Entfernung Erde, Lichtlaufzeit, Geschwindigkeit, Hinweis zum 3D-Modell (M12.4) */
export function craftRows(c: CraftInfo): InfoRow[] {
  return [
    { key: 'type', label: 'Typ', value: 'Raumsonde' },
    { key: 'start', label: 'Start', value: formatDate(c.startJd) },
    { key: 'sun', label: 'Entfernung Sonne', value: formatDistance(c.sunAu) },
    { key: 'earth', label: 'Entfernung Erde', value: formatDistance(c.earthAu) },
    { key: 'light', label: 'Lichtlaufzeit', value: `${formatSig(c.lightHours)} h` },
    { key: 'speed', label: 'Geschwindigkeit', value: `${formatSig(c.speedKmS)} km/s` },
    MODEL_ROW,
  ];
}

/** Begegnungs-Button: „Jupiter · 05.03.1979 · 349 000 km“ (Datum und Abstand der größten Annäherung) */
export function encounterLabel(bodyName: string, closestJd: number, closestKm: number): string {
  return `${bodyName} · ${formatDate(closestJd)} · ${formatSig(closestKm)} km`;
}

/** Daten des Fokus-Körpers in der Sandbox (M8.7): aus der N-Body-Sim, nicht aus Kepler */
export interface SandboxInfo {
  /** Massefaktor k */
  massFactor: number;
  /** Entfernung zur Sandbox-Sonne (AU) */
  sunAu: number;
  /** Geschwindigkeit relativ zur Sandbox-Sonne (km/s) */
  speedKmS: number;
}

/** Zeilen des Info-Panels in der Sandbox: Typ, Radius, Masse ×k, Entfernung Sonne, Geschwindigkeit; ohne Umlaufzeit und a/e/i. Sonne: nur Typ, Radius, Masse. */
export function sandboxRows(body: BodyData, s: SandboxInfo): InfoRow[] {
  const rows: InfoRow[] = [
    { key: 'type', label: 'Typ', value: TYPE_LABEL[body.type] },
    { key: 'radius', label: 'Radius', value: `${formatSig(body.radiusKm, 4)} km` },
    { key: 'mass', label: 'Masse', value: `×${formatFactor(s.massFactor)}` },
  ];
  if (body.type === 'star') return rows;
  rows.push(
    { key: 'sun', label: 'Entfernung Sonne', value: formatDistance(s.sunAu) },
    { key: 'speed', label: 'Geschwindigkeit', value: `${formatSig(s.speedKmS)} km/s` },
  );
  return rows;
}

const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Entfernung in AU; unter 0,01 AU in km */
export function formatDistance(au: number): string {
  return au < 0.01 ? `${formatSig(au * AU_KM)} km` : `${formatSig(au)} AU`;
}

/** Tage, ab 2 Jahren (730,5 d) Jahre */
export function formatPeriod(days: number): string {
  return days >= 730.5 ? `${formatSig(days / 365.25, 4)} a` : `${formatSig(days, 4)} d`;
}

/** Stunden bis 100 h, darüber Tage */
export function formatDuration(days: number): string {
  return days * 24 < 100 ? `${formatSig(days * 24, 4)} h` : `${formatSig(days, 4)} d`;
}

const TYPE_LABEL: Record<BodyData['type'], string> = { star: 'Stern', planet: 'Planet', dwarf: 'Zwergplanet', comet: 'Komet', moon: 'Mond' };

/** Anzeigename; der Fokus-Asteroid trägt Nummer und (falls vorhanden) Namen */
export function infoTitle(body: BodyData, asteroid?: AsteroidInfo): string {
  return asteroid ? (asteroid.name ? `${asteroid.num} ${asteroid.name}` : String(asteroid.num)) : body.name;
}

/**
 * Zeilen des Info-Panels für den Fokus (ADR 0004, M7.7), nur aus vorhandenen Daten.
 * `positions`: heliozentrisch (AU, ekliptikal) aller Körper inkl. Fokus-Asteroid; `bodies` zum Auflösen des Elternkörpers.
 * Sonne: nur Typ und Radius. Kometen (M10.4): „Kern“, Perihel letztes/nächstes und Schweif (mit `jd`), Hinweis zur genäherten Bahn.
 */
export function infoRows(
  body: BodyData,
  positions: ReadonlyMap<string, Vec3>,
  bodies: readonly BodyData[],
  asteroid?: AsteroidInfo,
  jd?: number,
): InfoRow[] {
  const rows: InfoRow[] = [];
  const add = (key: string, label: string, value: string) => rows.push({ key, label, value });
  const parent = body.parent ? bodies.find((b) => b.id === body.parent) : undefined;

  add('type', 'Typ', asteroid ? 'Asteroid' : body.type === 'moon' && parent ? `Mond von ${parent.name}` : TYPE_LABEL[body.type]);
  if (body.comet) add('radius', 'Kern', `≈ ${formatSig(body.radiusKm, 2)} km`);
  else add(
    'radius',
    'Radius',
    asteroid ? `≈ ${formatSig(body.radiusKm)} km (geschätzt, H ${formatSig(asteroid.H)})` : `${formatSig(body.radiusKm, 4)} km`,
  );
  if (body.type === 'star') return rows;

  // Monde: heliozentrisch über den Elternkörper
  const pos = positions.get(parent ? parent.id : body.id);
  if (pos) add('sun', 'Entfernung Sonne', formatDistance(Math.hypot(pos[0], pos[1], pos[2])));
  const earth = positions.get('earth');
  const self = positions.get(body.id);
  if (earth && self && body.id !== 'earth') add('earth', 'Entfernung Erde', formatDistance(dist(self, earth)));

  const o = body.orbit;
  if (o && o.L[1] !== 0) {
    add('period', 'Umlaufzeit', formatPeriod((360 / Math.abs(o.L[1])) * 36525));
  }
  const c = body.comet;
  if (c && o && jd !== undefined) {
    const periodDays = (360 / Math.abs(o.L[1])) * 36525;
    const last = c.tpJd + Math.floor((jd - c.tpJd) / periodDays) * periodDays;
    // vor dem Referenz-Perihel gibt die feste Ellipse kein sinnvolles „letztes“ Perihel
    add('perihelionLast', 'Letztes Perihel', last < c.tpJd ? '–' : formatDate(last));
    add('perihelionNext', 'Nächstes Perihel', formatDate(last + periodDays));
  }
  if (c && self) {
    const r = Math.hypot(self[0], self[1], self[2]);
    add('tail', 'Schweif', r >= TAIL_MAX_AU ? 'kein Schweif' : `≈ ${formatSig(tailLengthAu(c.tailAu1, r))} AU`);
  }
  const rate = body.rotation.rate;
  if (body.synchronous) add('day', 'Sterntag', 'gebunden');
  else if (body.spin === 'chaotic') add('day', 'Sterntag', 'chaotisch');
  else if (!body.spin && rate !== 0) add('day', 'Sterntag', `${formatDuration(360 / Math.abs(rate))}${rate < 0 ? ', rückläufig' : ''}`);

  if (o) {
    add('a', 'Halbachse a', parent ? `${formatSig(o.a[0] * AU_KM)} km` : `${formatSig(o.a[0])} AU`);
    add('e', 'Exzentrizität e', formatSig(o.e[0]));
    add('i', 'Inklination i', `${Math.abs(o.I[0]).toFixed(2).replace('.', ',')}°`);
    if (c) add('orbit', 'Bahn', `Elemente zum Perihel ${jdToDate(c.tpJd).getUTCFullYear()} (genähert)`);
  }
  return rows;
}

const EXO_TYPE_LABEL: Record<PlanetType, string> = { rocky: 'Gesteinsplanet', neptune: 'neptunartig', giant: 'Gasriese' };
/** Gleichgewichtstemperatur der Erde (K, Albedo 0) als Vergleich */
const EARTH_TEQ_K = 278;
/** Große Halbachse der Merkurbahn (AU, J2000) als Größenvergleich */
const MERCURY_A_AU = solarBodies.find((b) => b.id === 'mercury')!.orbit!.a[0];
const GUESS = ' (geschätzt)';

/** „Ein Jahr = 1,51 Tage“; ab 2 Jahren in Jahren */
export function formatYear(days: number): string {
  return days >= 730.5 ? `${formatSig(days / 365.25)} Jahre` : `${formatSig(days)} Tage`;
}

/**
 * Zeilen des Info-Panels im Exosystem (ADR 0006, M9.3). Stern: Typ, Radius, Masse, T_eff, Leuchtkraft, Entfernung.
 * Planet: Typ, Radius, Masse, Jahr, Entfernung Stern, Halbachse (+ % der Merkurbahn), Einstrahlung, T_eq, i; Defaults „(geschätzt)“.
 */
export function exoRows(body: BodyData, system: ExoSystem, positions: ReadonlyMap<string, Vec3>): InfoRow[] {
  const rows: InfoRow[] = [];
  const add = (key: string, label: string, value: string) => rows.push({ key, label, value });
  const star = system.star;
  if (body.type === 'star') {
    add('type', 'Typ', 'Stern');
    add('radius', 'Radius', `${formatSig(star.radiusSun)} R☉`);
    add('mass', 'Masse', `${formatSig(star.massSun)} M☉`);
    add('teff', 'T_eff', `${formatSig(star.teffK, 4)} K`);
    add('lum', 'Leuchtkraft', `${formatSig(starLuminositySun(star))} L☉`);
    if (system.distancePc != null) add('dist', 'Entfernung', formatLightYears(system.distancePc));
    return rows;
  }
  const p = resolvePlanets(system).find((r) => r.id === body.id);
  if (!p) return infoRows(body, positions, [body]);
  const guess = (field: string) => (p.estimated.includes(field) ? GUESS : '');
  add('type', 'Typ', EXO_TYPE_LABEL[planetType(p.radiusEarth)]);
  add('radius', 'Radius', `${formatSig(p.radiusEarth)} R⊕${guess('radiusEarth')}`);
  if (p.massEarth !== null) add('mass', 'Masse', `${formatSig(p.massEarth)} M⊕`);
  add('period', 'Ein Jahr', `${formatYear(p.periodDays)}`);
  const pos = positions.get(body.id);
  add('sun', 'Entfernung Stern', formatDistance(pos ? Math.hypot(pos[0], pos[1], pos[2]) : p.aAu));
  add('a', 'Halbachse a', `${formatDistance(p.aAu)} · ${formatSig((100 * p.aAu) / MERCURY_A_AU)} % der Merkurbahn`);
  if (p.e > 0 || p.estimated.includes('e')) add('e', 'Exzentrizität e', `${formatSig(p.e)}${guess('e')}`);
  if (p.e > 0) add('omega', 'Periastron ω', `${formatSig(p.omegaDeg, 4)}°${guess('omegaDeg')}`);
  add('insolation', 'Einstrahlung', `${formatSig(insolationEarth(starLuminositySun(star), p.aAu))} × Erde`);
  add('teq', 'T_eq', `${formatSig(equilibriumTempK(star.teffK, star.radiusSun, p.aAu))} K · Erde ${EARTH_TEQ_K} K`);
  add('i', 'i zur Sichtlinie', `${formatSig(p.inclinationDeg, 5)}°${guess('inclinationDeg')}`);
  if (p.positionEstimated) add('pos', 'Hinweis', 'Bahnposition geschätzt');
  return rows;
}

const PERIHEL = 'Perihel: der sonnennächste Punkt der Bahn.';

/** Erklärungen zu weniger geläufigen Zeilen, je Beschriftung (ⓘ im Panel) */
export const HINTS: Readonly<Record<string, string>> = {
  'Halbachse a': 'Große Halbachse: der halbe längste Durchmesser der Bahnellipse, grob der mittlere Abstand zum Zentralkörper.',
  'Exzentrizität e': 'Wie stark die Bahn vom Kreis abweicht: 0 ist ein Kreis, nahe 1 eine sehr lang gezogene Ellipse.',
  'Inklination i': 'Neigung der Bahnebene gegen die Ekliptik, die Ebene der Erdbahn.',
  'i zur Sichtlinie': 'Neigung der Bahn gegen die Himmelsebene: Bei 90° sehen wir sie genau von der Kante.',
  Sterntag: 'Eine Drehung um die eigene Achse, gemessen an den Sternen (nicht von Mittag zu Mittag). „Gebunden“: eine Drehung je Umlauf. „Chaotisch“: taumelt ohne feste Periode.',
  'Letztes Perihel': PERIHEL,
  'Nächstes Perihel': PERIHEL,
  'Periastron ω': 'Lage des sternnächsten Punkts auf der Bahn, als Winkel angegeben.',
  Einstrahlung: 'Sternenergie je Fläche im Vergleich zu dem, was die Erde von der Sonne bekommt.',
  T_eq: 'Gleichgewichtstemperatur, berechnet ohne Atmosphäre und Rückstrahlung. Die echte Oberfläche kann deutlich abweichen.',
  T_eff: 'Effektivtemperatur: die Temperatur der leuchtenden Sternoberfläche.',
  Leuchtkraft: 'Gesamte abgestrahlte Leistung; L☉ ist die der Sonne.',
  Lichtlaufzeit: 'So lange braucht ein Funksignal zwischen Objekt und Erde.',
};

export interface InfoPanel {
  /** Fokus-Körper (`null` = Übersicht, Panel verborgen) */
  update(body: BodyData | null, positions: ReadonlyMap<string, Vec3>, bodies: readonly BodyData[], asteroid?: AsteroidInfo, exo?: ExoSystem | null, jd?: number): void;
  /** Fokus-Körper in der Sandbox (statt `update`); `null` verbirgt das Panel */
  updateSandbox(body: BodyData | null, info: SandboxInfo | null): void;
  /** Fokus-Raumsonde (statt `update`); `null` verbirgt das Panel */
  updateCraft(craft: CraftInfo | null): void;
  /** Fokus-Satellit (statt `update`); `null` verbirgt das Panel */
  updateSatellite(sat: SatelliteInfo | null): void;
  /** Zeilen am Handy wieder zuklappen */
  collapse(): void;
}

/**
 * Info-Panel: Desktop oben rechts (alle Zeilen), Handy ≤ 600 px einzeilige Leiste unten (Name · Entfernung zur Sonne),
 * ein Tipp klappt die übrigen Zeilen auf; Esc und Fokuswechsel klappen zu (CSS wertet `open` nur am Handy aus).
 * Das DOM wird nur bei geänderter Ausgabe neu geschrieben.
 */
export function createInfoPanel(root: HTMLElement, onEncounter: (jd: number) => void = () => {}, onOpen: () => void = () => {}): InfoPanel {
  const head = el('button', { type: 'button' });
  head.className = 'info-head';
  head.setAttribute('aria-expanded', 'false');
  head.tabIndex = -1; // am Desktop ohne Funktion; am Handy per Tipp bedienbar
  const nameEl = el('span');
  nameEl.className = 'info-name';
  const sumEl = el('span');
  sumEl.className = 'info-sum';
  head.append(nameEl, sumEl);
  const list = el('dl');
  list.className = 'info-rows';
  const enc = el('div');
  enc.className = 'info-enc';
  const fact = el('div');
  fact.className = 'info-fact';
  const factTitle = el('div', { textContent: 'Wusstest du?' });
  factTitle.className = 'info-fact-title';
  const factText = el('p');
  fact.append(factTitle, factText);
  const tip = el('div');
  tip.className = 'info-tip';
  tip.id = 'info-tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  root.append(head, list, enc, fact, tip);

  const hideTip = () => {
    tip.hidden = true;
  };
  /** Über dem ⓘ, falls dort Platz ist, sonst darunter; `fixed`, damit das Panel nichts abschneidet oder springt */
  const showTip = (anchor: HTMLElement, text: string) => {
    tip.textContent = text;
    tip.hidden = false;
    const panel = root.getBoundingClientRect();
    const at = anchor.getBoundingClientRect();
    tip.style.left = `${panel.left}px`;
    tip.style.width = `${panel.width}px`;
    const above = at.top - tip.offsetHeight - 4;
    tip.style.top = `${above >= 4 ? above : at.bottom + 4}px`;
  };
  const hintButton = (label: string, text: string) => {
    const b = el('button', { type: 'button', textContent: 'ⓘ' });
    b.className = 'info-hint';
    b.setAttribute('aria-label', `Erklärung: ${label}`);
    b.setAttribute('aria-describedby', tip.id);
    for (const type of ['pointerenter', 'focus', 'click']) b.addEventListener(type, () => showTip(b, text));
    b.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') hideTip();
    });
    b.addEventListener('blur', hideTip);
    return b;
  };
  // Touch: Tipp daneben schließt (iOS fokussiert Buttons nicht, `blur` käme nie)
  document.addEventListener('pointerdown', (e) => {
    if (!(e.target instanceof Element && e.target.closest('.info-hint'))) hideTip();
  });
  root.addEventListener('scroll', hideTip);

  const setOpen = (open: boolean) => {
    root.classList.toggle('open', open);
    if (!open) hideTip();
    head.setAttribute('aria-expanded', String(open));
  };
  head.addEventListener('click', () => {
    const open = !root.classList.contains('open');
    setOpen(open);
    if (open) onOpen();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    setOpen(false);
    hideTip();
  });

  let lastKey = '';
  let lastId: string | null = null;
  /** Beschriftungen der aufgebauten Zeilen und ihre Werte-Zellen */
  let labels = '';
  let values: HTMLElement[] = [];
  /** Gemeinsamer Schreibpfad: Panel nur bei geänderter Ausgabe neu schreiben */
  const show = (id: string | null, title: string, rows: InfoRow[]) => {
    root.hidden = id === null;
    if (id !== lastId) {
      lastId = id;
      setOpen(false);
      hideTip();
      enc.replaceChildren(); // Begegnungs-Buttons gehören zur Sonde (siehe updateCraft)
      const text = factTextFor(id);
      factText.textContent = text ?? '';
      fact.hidden = !text;
    }
    if (id === null) {
      lastKey = '';
      return false;
    }
    const key = title + '|' + rows.map((r) => `${r.label}=${r.value}`).join('|');
    if (key === lastKey) return false;
    lastKey = key;
    nameEl.textContent = title;
    const sum = rows.find((r) => r.key === 'sun') ?? rows[0];
    sumEl.textContent = sum ? sum.value : '';
    // Bei gleichen Zeilen nur die Werte tauschen: sonst verschwände das ⓘ samt Erklärung bei jedem Zeitschritt
    const shape = id + '|' + rows.map((r) => r.label).join('|');
    if (shape === labels) {
      rows.forEach((r, n) => (values[n]!.textContent = r.value));
      return true;
    }
    labels = shape;
    hideTip();
    values = rows.map((r) => el('dd', { textContent: r.value }));
    list.replaceChildren(
      ...rows.flatMap((r, n) => {
        const dt = el('dt', { textContent: r.label });
        const hint = HINTS[r.label];
        if (hint) dt.append(' ', hintButton(r.label, hint));
        return [dt, values[n]!];
      }),
    );
    return true;
  };
  return {
    collapse: () => setOpen(false),
    update(body, positions, bodies, asteroid, exo, jd) {
      const id = body ? (asteroid ? `asteroid:${asteroid.num}` : body.id) : null;
      const rows = !body ? [] : exo ? exoRows(body, exo, positions) : infoRows(body, positions, bodies, asteroid, jd);
      show(id, body ? infoTitle(body, asteroid) : '', rows);
    },
    updateSandbox(body, info) {
      show(body && info ? `sandbox:${body.id}` : null, body?.name ?? '', body && info ? sandboxRows(body, info) : []);
    },
    updateSatellite(sat) {
      show(sat ? `sat:${sat.id}` : null, sat?.name ?? '', sat ? satelliteRows(sat) : []);
    },
    updateCraft(craft) {
      const id = craft ? `craft:${craft.id}` : null;
      const fresh = id !== lastId;
      show(id, craft?.name ?? '', craft ? craftRows(craft) : []);
      if (!craft || !fresh || craft.encounters.length === 0) return;
      // Buttons einmal je Sonde bauen: die Zeilen darüber ändern sich pro Frame, ein Klick darf nicht in einen Neuaufbau fallen
      const title = el('div', { textContent: 'Begegnungen' });
      title.className = 'info-enc-title';
      enc.replaceChildren(
        title,
        ...craft.encounters.map((e) => {
          const b = el('button', { type: 'button', textContent: e.label });
          b.addEventListener('click', () => onEncounter(e.jd));
          return b;
        }),
      );
    },
  };
}

export { formatLightYears, formatSig };
