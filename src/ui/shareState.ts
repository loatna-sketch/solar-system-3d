import { parseAsteroidId } from '../sim/belt';
import { dateToJd, jdToDate } from '../sim/time';
import { formatHide, parseHide, type HiddenGroups } from '../visibility';

/** Geschwindigkeits-Presets der Zeitsteuerung (ADR 0007): Schlüssel für die URL, Label und Tage pro Sekunde */
export const SPEEDS = [
  { key: 'realtime', label: 'Echtzeit', daysPerSecond: 1 / 86_400 },
  { key: 'minute', label: '1 Minute/s', daysPerSecond: 1 / 1440 },
  { key: 'hour', label: '1 Stunde/s', daysPerSecond: 1 / 24 },
  { key: 'day', label: '1 Tag/s', daysPerSecond: 1 },
  { key: 'week', label: '1 Woche/s', daysPerSecond: 7 },
  { key: 'month', label: '1 Monat/s', daysPerSecond: 30.436875 },
  { key: 'year', label: '1 Jahr/s', daysPerSecond: 365.2425 },
] as const;

export type SpeedKey = (typeof SPEEDS)[number]['key'];

/** Nächstliegendes Preset (logarithmischer Abstand) */
export function nearestSpeed(daysPerSecond: number): (typeof SPEEDS)[number] {
  const distance = (rate: number) => Math.abs(Math.log(rate / daysPerSecond));
  return SPEEDS.reduce((best, s) => (distance(s.daysPerSecond) < distance(best.daysPerSecond) ? s : best));
}

/** Höchstes Tempo bei der Auswahl eines Erdorbiters (Umläufe je Sekunde, ADR 0011) */
export const MAX_TURNS_PER_SECOND = 0.1;

/**
 * Tempo nach der Auswahl eines Erdorbiters durch den User (Tage je Sekunde): die schnellste Stufe mit höchstens
 * `MAX_TURNS_PER_SECOND` Umläufen, aber nie schneller als das aktuelle Tempo. Richtung und Pause bleiben Sache der Uhr.
 */
export function slowedSpeed(daysPerSecond: number, periodDays: number): number {
  const fits = SPEEDS.filter((s) => s.daysPerSecond <= MAX_TURNS_PER_SECOND * periodDays);
  return Math.min(daysPerSecond, (fits.at(-1) ?? SPEEDS[0]).daysPerSecond);
}

/** Teilbarer Zustand der Ansicht. `null`/`false`/`1` = Default, der in der URL entfällt */
export interface ShareState {
  /** Körper-ID, `asteroid:<n>` oder Sonden-ID; `null` = Übersicht */
  focus: string | null;
  /** ISO-UTC auf Sekunden, z. B. `2017-08-21T18:26:00Z`; `null` = jetzt */
  t: string | null;
  speed: SpeedKey;
  direction: 1 | -1;
  paused: boolean;
  real: boolean;
  sandbox: boolean;
  /** Ausgeblendete Objektgruppen (ADR 0010) */
  hide: HiddenGroups;
  /** Himmel von der Erde (ADR 0013); der Standort steht nie im Link */
  sky: boolean;
}

export interface ShareContext {
  /** Gültige Körper-IDs des gewählten Systems */
  ids: ReadonlySet<string>;
  /** Körper-IDs, die in der Sandbox wählbar sind */
  sandboxIds: ReadonlySet<string>;
  /** Sonnensystem: Sandbox und Asteroiden erlaubt (Exosysteme: nein) */
  solar: boolean;
  /** Startgeschwindigkeit des Systems (entfällt in der URL) */
  defaultSpeed: SpeedKey;
}

/** Von diesem Modul verwaltete Parameter; alle übrigen (`system`, `quality`, …) bleiben unangetastet */
const MANAGED = ['focus', 't', 'speed', 'dir', 'paused', 'scale', 'sandbox', 'hide', 'view'] as const;

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** ISO-UTC (Sekunden) → jd; `null` bei ungültigem Format, unmöglichem Datum oder Jahr außerhalb 0001–9999 */
export function jdFromShareT(t: string): number | null {
  if (!ISO_UTC.test(t)) return null;
  const d = new Date(t);
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1 || d.toISOString().slice(0, 19) + 'Z' !== t) return null;
  return dateToJd(d);
}

/** jd → ISO-UTC auf Sekunden (gerundet gegen Gleitkomma-Rauschen); `null` außerhalb 0001–9999 */
export function shareTFromJd(jd: number): string | null {
  const d = new Date(Math.round(jdToDate(jd).getTime() / 1000) * 1000);
  const y = d.getUTCFullYear();
  if (Number.isNaN(y) || y < 1 || y > 9999) return null;
  return d.toISOString().slice(0, 19) + 'Z';
}

/** Liest den Zustand aus der Query; ungültige Werte fallen einzeln auf den Default zurück */
export function parseShareState(search: string, ctx: ShareContext): ShareState {
  const p = new URLSearchParams(search);
  const state: ShareState = { focus: null, t: null, speed: ctx.defaultSpeed, direction: 1, paused: false, real: false, sandbox: false, hide: parseHide(p.get('hide')), sky: false };

  const speed = SPEEDS.find((s) => s.key === p.get('speed'));
  if (speed) state.speed = speed.key;
  if (p.get('dir') === '-1') state.direction = -1;
  if (p.get('paused') === '1') state.paused = true;
  if (p.get('scale') === 'real') state.real = true;
  if (ctx.solar && p.get('sandbox') === '1') state.sandbox = true;
  if (ctx.solar && !state.sandbox && p.get('view') === 'sky') state.sky = true;
  const t = p.get('t');
  if (t !== null && jdFromShareT(t) !== null) state.t = t;

  const focus = p.get('focus');
  if (focus !== null) {
    const known = ctx.solar && parseAsteroidId(focus) !== null ? !state.sandbox : ctx.ids.has(focus) && (!state.sandbox || ctx.sandboxIds.has(focus));
    if (known) state.focus = focus;
  }
  return state;
}

/** Query-String (mit führendem `?`, oder `''`) für den Zustand; übrige Parameter aus `search` bleiben, Defaults entfallen */
export function shareSearch(state: ShareState, search: string, defaultSpeed: SpeedKey): string {
  const p = new URLSearchParams(search);
  for (const k of MANAGED) p.delete(k);
  const rest = p.toString();
  const own: [string, string][] = [];
  if (state.focus) own.push(['focus', state.focus]);
  if (state.t) own.push(['t', state.t]);
  if (state.speed !== defaultSpeed) own.push(['speed', state.speed]);
  if (state.direction === -1) own.push(['dir', '-1']);
  if (state.paused) own.push(['paused', '1']);
  if (state.real) own.push(['scale', 'real']);
  if (state.sandbox) own.push(['sandbox', '1']);
  const hide = formatHide(state.hide);
  if (hide) own.push(['hide', hide]);
  if (state.sky) own.push(['view', 'sky']);
  // ':' und ',' bleiben lesbar (`asteroid:433`, `…T18:26:00Z`, `hide=belt,comets`)
  const mine = own.map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%3A/g, ':').replace(/%2C/g, ',')}`).join('&');
  const query = [rest, mine].filter(Boolean).join('&');
  return query ? `?${query}` : '';
}

/**
 * Link-Fokus auf Raumsonde oder Satellit (ADR 0011, M14.3): `sources` je Datensatz die bekannten IDs, `null` = lädt noch
 * (gescheitert = leer). Wählen, sobald die ID bekannt ist; verwerfen erst, wenn alle Quellen fertig sind.
 */
export function pendingMarkerFocus(id: string, sources: readonly (Pick<ReadonlySet<string>, 'has'> | null)[]): 'select' | 'drop' | 'wait' {
  if (sources.some((s) => s?.has(id))) return 'select';
  return sources.every((s) => s !== null) ? 'drop' : 'wait';
}
