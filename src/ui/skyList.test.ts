import { describe, expect, it } from 'vitest';
import { dateToJd } from '../sim/time';
import { compassName, eventTime, skyRowText, type SkyPosition } from './skyList';

const jd = (iso: string) => dateToJd(new Date(iso));
const now = jd('2026-12-28T15:00:00Z'); // 16:00 in Wien
const mars: SkyPosition = { id: 'mars', azimuthDeg: 135, altitudeDeg: 23.4 };
const text = (riseSet: Parameters<typeof skyRowText>[2], position = mars) => skyRowText('Mars', position, riseSet, now, 'Europe/Vienna');

describe('Himmelsrichtung', () => {
  it('acht Sektoren zu 45°, Norden beiderseits von 0°', () => {
    expect([0, 22, 23, 90, 180, 270, 337, 338, 359.9].map(compassName)).toEqual(['N', 'N', 'NO', 'O', 'S', 'W', 'NW', 'N', 'N']);
  });
});

describe('Zeiten in Ortszeit', () => {
  it('heute ohne, an einem anderen Tag mit Datum; auf Minuten gerundet', () => {
    expect(eventTime(jd('2026-12-28T17:41:40Z'), now, 'Europe/Vienna')).toBe('18:42');
    expect(eventTime(jd('2026-12-29T06:10:00Z'), now, 'Europe/Vienna')).toBe('29.12. 07:10');
    expect(eventTime(jd('2026-12-28T23:30:00Z'), now, 'Europe/Vienna')).toBe('29.12. 00:30'); // Tageswechsel der Zone, nicht UTC
  });
  it('kurz vor Mitternacht gilt noch der alte Tag', () => {
    expect(eventTime(jd('2026-12-28T23:10:00Z'), jd('2026-12-28T22:59:40Z'), 'Europe/Vienna')).toBe('29.12. 00:10');
  });
});

describe('Tabellentexte', () => {
  it('Höhe, Richtung, Auf- und Untergang', () => {
    expect(text({ rise: jd('2026-12-28T17:42:00Z'), set: jd('2026-12-29T06:10:00Z'), up: true })).toBe('Mars · 23° SO · ↑ 18:42 · ↓ 29.12. 07:10');
  });
  it('ohne Ereignis, mit nur einem, und solange gerechnet wird', () => {
    expect(text({ rise: null, set: null, up: true })).toBe('Mars · 23° SO · ganztägig sichtbar');
    expect(text({ rise: null, set: null, up: false }, { ...mars, altitudeDeg: -12.2 })).toBe('Mars · −12° SO · ganztägig unter dem Horizont');
    expect(text({ rise: null, set: jd('2026-12-28T17:00:00Z'), up: true })).toBe('Mars · 23° SO · ↓ 18:00');
    expect(text(undefined, { ...mars, altitudeDeg: -0.3 })).toBe('Mars · 0° SO · …');
  });
});
