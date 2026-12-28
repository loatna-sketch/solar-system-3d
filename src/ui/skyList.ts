// Himmelsliste (ADR 0013, M16.9): Höhe, Richtung, Auf- und Untergang der neun Körper in Ortszeit.
import { bodies } from '../data/bodies';
import { createRiseSetCache, findRiseSet, heightAboveHorizon, type RiseSet } from '../sim/riseSet';
import { jdToDate } from '../sim/time';
import { el } from './dom';
import type { Homebase } from './homebase';

export const SKY_IDS = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
export const COMPASS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
export const SKY_LIST_FOOTER = '± 2 min, flacher Horizont';

/** Scheinbare Lage eines Körpers (Höhe mit Refraktion) */
export interface SkyPosition {
  id: string;
  azimuthDeg: number;
  altitudeDeg: number;
}

export const compassName = (azimuthDeg: number): string => COMPASS[Math.round(azimuthDeg / 45) % 8];

const formats = new Map<string, Intl.DateTimeFormat>();

/** Datum („29.12.“) und Uhrzeit („07:10“) in der Zone, auf Minuten gerundet */
function localParts(jd: number, timeZone: string): { date: string; time: string } {
  let format = formats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('de-AT', { timeZone, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    formats.set(timeZone, format);
  }
  const parts = format.formatToParts(new Date(Math.round(jdToDate(jd).getTime() / 60_000) * 60_000));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value;
  return { date: `${get('day')}.${get('month')}.`, time: `${get('hour')}:${get('minute')}` };
}

/** „18:42“, an einem anderen Tag als `now` mit Datum („29.12. 07:10“) */
export function eventTime(jd: number, now: number, timeZone: string): string {
  const { date, time } = localParts(jd, timeZone);
  return date === localParts(now, timeZone).date ? time : `${date} ${time}`;
}

/** „Mars · 23° SO · ↑ 18:42 · ↓ 07:10“; `riseSet` fehlt, solange noch gerechnet wird */
export function skyRowText(name: string, position: SkyPosition, riseSet: RiseSet | undefined, now: number, timeZone: string): string {
  const altitude = Math.round(position.altitudeDeg) || 0; // kein „−0“
  const head = `${name} · ${altitude < 0 ? `−${-altitude}` : altitude}° ${compassName(position.azimuthDeg)}`;
  if (!riseSet) return `${head} · …`;
  const { rise, set, up } = riseSet;
  if (rise === null && set === null) return `${head} · ganztägig ${up ? 'sichtbar' : 'unter dem Horizont'}`;
  // in der Reihenfolge ↑ ↓; an den Polen kann eines von beiden fehlen
  const events = [rise === null ? '' : `↑ ${eventTime(rise, now, timeZone)}`, set === null ? '' : `↓ ${eventTime(set, now, timeZone)}`];
  return [head, ...events.filter(Boolean)].join(' · ');
}

export interface SkyList {
  element: HTMLElement;
  /** je Frame aufrufbar; rechnet höchstens einen Körper neu */
  update(jd: number, site: Homebase, positions: readonly SkyPosition[]): void;
  /** Zeile markieren; `null` hebt die Markierung auf */
  mark(id: string | null): void;
}

export function createSkyList(onPick: (id: string) => void): SkyList {
  const element = el('div', { id: 'sky-list' });
  const rows = new Map(
    SKY_IDS.map((id) => {
      const body = bodies.find((b) => b.id === id)!;
      const row = el('button', { type: 'button', textContent: body.name, title: 'Dorthin blicken' });
      row.dataset.id = id;
      row.addEventListener('click', () => {
        row.blur(); // die Leertaste gehört der Uhr
        onPick(id);
      });
      element.append(row);
      return [id, { row, name: body.name }];
    }),
  );
  element.append(el('small', { textContent: SKY_LIST_FOOTER }));

  let site: Homebase;
  const cache = createRiseSetCache(SKY_IDS, (id, jd) => findRiseSet(heightAboveHorizon(bodies, id, site), jd));

  return {
    element,
    update(jd, next, positions) {
      site = next;
      const results = cache.update(jd, site);
      for (const position of positions) {
        const { row, name } = rows.get(position.id)!;
        const text = skyRowText(name, position, results.get(position.id), jd, site.tz);
        if (row.textContent !== text) row.textContent = text;
      }
    },
    mark(id) {
      for (const [key, { row }] of rows) {
        row.classList.toggle('marked', key === id);
        row.setAttribute('aria-pressed', String(key === id));
      }
    },
  };
}
