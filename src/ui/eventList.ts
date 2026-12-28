import type { BodyData } from '../data/bodies';
import { EVENTS_MAX_JD, EVENTS_MIN_JD, findEvents, type SkyEvent } from '../sim/events';
import { jdToDate } from '../sim/time';
import { el } from './dom';

/** Fenster, aus dem die Liste gerechnet wird (ADR 0007: 2 Jahre ab `clock.jd`) */
export const WINDOW_DAYS = 730.5;
export const ROWS = 8;

const pad = (n: number) => String(n).padStart(2, '0');

const PLANET = {
  mercury: { name: 'Merkur', symbol: '☿' },
  venus: { name: 'Venus', symbol: '♀' },
  mars: { name: 'Mars', symbol: '♂' },
  jupiter: { name: 'Jupiter', symbol: '♃' },
  saturn: { name: 'Saturn', symbol: '♄' },
  uranus: { name: 'Uranus', symbol: '♅' },
  neptune: { name: 'Neptun', symbol: '♆' },
} as const;
const planet = (id: string) => PLANET[id as keyof typeof PLANET] ?? { name: id, symbol: '' };

const SOLAR = { total: 'Totale', annular: 'Ringförmige', partial: 'Partielle' } as const;
const LUNAR = { total: 'Totale', partial: 'Partielle' } as const;

export interface EventRow {
  symbol: string;
  text: string;
  /** „TT.MM.JJJJ hh:mm“ (UTC) */
  date: string;
  event: SkyEvent;
}

/** Fußzeile: Genauigkeitsgrenzen aus M10.6 (gemessen 1950–2050 gegen astronomy-engine) */
export const EVENTS_FOOTER =
  'Zeiten in UTC, aus dem Modell: Finsternis ±3 min (Typ in 99 % der Sonnenfinsternisse richtig), Opposition ±0,2 d, Konjunktion ±0,5 d. ' +
  'Kein Sichtbarkeitsgebiet, keine Lichtlaufzeit, nur 1800–2050.';

export function formatEventDate(jd: number): string {
  const d = new Date(Math.round(jdToDate(jd).getTime() / 60_000) * 60_000);
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${String(d.getUTCFullYear()).padStart(4, '0')} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function describe(e: SkyEvent): { symbol: string; text: string } {
  switch (e.kind) {
    case 'solar-eclipse':
      return { symbol: '☀', text: `${SOLAR[e.type as keyof typeof SOLAR] ?? ''} Sonnenfinsternis`.trim() };
    case 'lunar-eclipse':
      return { symbol: '☾', text: e.type === 'penumbral' ? 'Halbschatten-Mondfinsternis' : `${LUNAR[e.type as keyof typeof LUNAR] ?? ''} Mondfinsternis`.trim() };
    case 'opposition': {
      const p = planet(e.bodies[0]);
      return { symbol: p.symbol, text: `${p.name} in Opposition` };
    }
    case 'conjunction': {
      const [a, b] = e.bodies.map(planet);
      return { symbol: a.symbol + b.symbol, text: `${a.name}–${b.name} ${e.sepDeg.toFixed(1).replace('.', ',')}°` };
    }
  }
}

/** Die nächsten `n` Ereignisse ab `now` (nach Zeit sortiert) als Zeilen */
export function eventRows(events: readonly SkyEvent[], now: number, n = ROWS): EventRow[] {
  return events
    .filter((e) => e.jd >= now)
    .sort((a, b) => a.jd - b.jd)
    .slice(0, n)
    .map((event) => ({ ...describe(event), date: formatEventDate(event.jd), event }));
}

/** Text bei leerer Liste: außerhalb des Modellbereichs oder zu nah am Ende */
export function emptyText(now: number): string {
  return now < EVENTS_MIN_JD || now >= EVENTS_MAX_JD ? 'Außerhalb des Modellbereichs (1800–2050)' : 'Keine weiteren Ereignisse bis 2050';
}

export interface Jump {
  jd: number;
  daysPerSecond: number;
  /** Körper-ID für den Fokus */
  focus: string;
  /** Körper, zu dem der Blick im Himmel dreht (M16.9) */
  sky: string;
  /** Trotz ausgeblendeter Gruppen zeigen (ADR 0010): Erdmond bei Finsternissen */
  reveal: string[];
}

/** „Springe zu“ (ADR 0007): Finsternis −6 h / Erde, Opposition −3 d / Planet, Konjunktion −3 d / Erde; vorwärts, Pause aus */
export function jumpFor(e: SkyEvent): Jump {
  switch (e.kind) {
    case 'solar-eclipse':
    case 'lunar-eclipse':
      return { jd: e.jd - 0.25, daysPerSecond: 1 / 24, focus: 'earth', reveal: ['moon'], sky: e.kind === 'solar-eclipse' ? 'sun' : 'moon' };
    case 'opposition':
      return { jd: e.jd - 3, daysPerSecond: 1, focus: e.bodies[0], reveal: [], sky: e.bodies[0] };
    case 'conjunction':
      return { jd: e.jd - 3, daysPerSecond: 1, focus: 'earth', reveal: [], sky: e.bodies[0] };
  }
}

/** Gecachtes Suchfenster: `findEvents` läuft über [jd − BACK, jd + 2 a]; die Zeilen werden daraus billig je Frame gefiltert */
export const BACK_DAYS = 365;
export interface EventWindow {
  fromJd: number;
  toJd: number;
}

/** Neu suchen bei Sprung, rückwärts aus dem Fenster oder wenn weniger als ein Jahr Vorlauf bleibt (Zeilen kommen aus dem Cache) */
export function needsRefresh(w: EventWindow | null, jd: number, jumped: boolean): boolean {
  return w === null || jumped || jd < w.fromJd || jd > w.toJd - BACK_DAYS;
}

export interface EventList {
  update(jd: number): void;
  /** Datumssprung: Fenster ab dem neuen `jd` */
  invalidate(): void;
  /** Aus in Sandbox und Exosystem */
  setEnabled(on: boolean): void;
  /** Liste zuklappen wie beim Start */
  close(): void;
}

/** Button „Ereignisse“ + aufklappbare Liste im Zeitpanel. `onJump` führt Uhr, Geschwindigkeit und Fokus nach. */
export function createEventList(root: HTMLElement, getBodies: () => readonly BodyData[], onJump: (j: Jump) => void): EventList {
  const toggle = el('button', { type: 'button', className: 'tc-events-toggle', textContent: 'Ereignisse', title: 'Nächste Finsternisse, Oppositionen, Konjunktionen' });
  const panel = el('div', { className: 'tc-events', hidden: true });
  root.append(toggle, panel);

  let enabled = true;
  let open = false;
  let win: EventWindow | null = null;
  let cache: SkyEvent[] = [];
  let jumped = true;
  let shownKey = '';

  const render = (jd: number) => {
    if (needsRefresh(win, jd, jumped)) {
      cache = findEvents(getBodies(), jd - BACK_DAYS, jd + WINDOW_DAYS);
      win = { fromJd: jd - BACK_DAYS, toJd: jd + WINDOW_DAYS };
      jumped = false;
    }
    const rows = eventRows(cache, jd);
    const key = rows.length ? rows.map((r) => r.event.jd).join(',') : emptyText(jd);
    if (key === shownKey) return;
    shownKey = key;
    panel.replaceChildren();
    if (rows.length === 0) panel.append(el('div', { className: 'tc-events-empty', textContent: emptyText(jd) }));
    for (const r of rows) {
      const b = el('button', { type: 'button', className: 'tc-event', title: 'Springe zu' });
      b.append(el('span', { className: 'tc-event-sym', textContent: r.symbol }), el('span', { textContent: `${r.text} · ${r.date}` }));
      b.addEventListener('click', () => onJump(jumpFor(r.event)));
      panel.append(b);
    }
    panel.append(el('div', { className: 'tc-events-foot', textContent: EVENTS_FOOTER }));
  };

  const sync = () => {
    toggle.disabled = !enabled;
    panel.hidden = !(open && enabled);
  };
  toggle.addEventListener('click', () => {
    open = !open;
    if (open) jumped = true; // beim Aufklappen frisch ab clock.jd
    sync();
    if (open) shownKey = '';
  });
  sync();

  return {
    update(jd) {
      if (!open || !enabled) return;
      render(jd);
    },
    invalidate() {
      jumped = true;
    },
    setEnabled(on) {
      enabled = on;
      sync();
    },
    close() {
      open = false;
      sync();
    },
  };
}
