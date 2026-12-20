import { describe, expect, it } from 'vitest';
import { bodies } from '../data/bodies';
import { findEvents, type SkyEvent } from '../sim/events';
import { dateToJd } from '../sim/time';
import { EVENTS_FOOTER, WINDOW_DAYS, eventRows, jumpFor, needsRefresh, emptyText } from './eventList';

const jd = (iso: string) => dateToJd(new Date(iso));
const ev = (kind: SkyEvent['kind'], iso: string, bodiesIds: string[], extra: Partial<SkyEvent> = {}): SkyEvent => ({ kind, jd: jd(iso), bodies: bodiesIds, sepDeg: 0.1, ...extra });

describe('eventRows', () => {
  const events = [
    ev('conjunction', '2020-12-21T13:00:00Z', ['jupiter', 'saturn']),
    ev('solar-eclipse', '2017-08-21T18:26:00Z', ['sun', 'moon'], { type: 'total' }),
    ev('lunar-eclipse', '2018-01-31T13:30:00Z', ['earth', 'moon'], { type: 'penumbral' }),
    ev('opposition', '2018-07-27T05:00:00Z', ['mars']),
    ev('solar-eclipse', '2016-03-09T01:58:00Z', ['sun', 'moon'], { type: 'total' }),
  ];

  it('sortiert, filtert ab now und formatiert Symbol, Typtext, Datum', () => {
    const rows = eventRows(events, jd('2017-01-01T00:00:00Z'));
    expect(rows.map((r) => `${r.symbol} ${r.text} · ${r.date}`)).toEqual([
      '☀ Totale Sonnenfinsternis · 21.08.2017 18:26',
      '☾ Halbschatten-Mondfinsternis · 31.01.2018 13:30',
      '♂ Mars in Opposition · 27.07.2018 05:00',
      '♃♄ Jupiter–Saturn 0,1° · 21.12.2020 13:00',
    ]);
  });

  it('höchstens 8 Zeilen', () => {
    const many = Array.from({ length: 20 }, (_, i) => ev('opposition', `2020-01-${String(i + 1).padStart(2, '0')}T00:00:00Z`, ['mars']));
    expect(eventRows(many, jd('2019-01-01T00:00:00Z'))).toHaveLength(8);
  });

  it('Typtexte ringförmig/partiell/total', () => {
    const t = (kind: SkyEvent['kind'], type: SkyEvent['type']) => eventRows([ev(kind, '2020-01-01T00:00:00Z', [], { type })], 0)[0].text;
    expect(t('solar-eclipse', 'annular')).toBe('Ringförmige Sonnenfinsternis');
    expect(t('solar-eclipse', 'partial')).toBe('Partielle Sonnenfinsternis');
    expect(t('lunar-eclipse', 'total')).toBe('Totale Mondfinsternis');
    expect(t('lunar-eclipse', 'partial')).toBe('Partielle Mondfinsternis');
  });

  it('echte Liste ab 2026-12-20: 8 Zeilen, aufsteigend', () => {
    const now = jd('2026-12-20T00:00:00Z');
    const rows = eventRows(findEvents(bodies, now, now + WINDOW_DAYS), now);
    expect(rows).toHaveLength(8);
    expect(rows[0].event.jd).toBeGreaterThanOrEqual(now);
    for (let i = 1; i < rows.length; i++) expect(rows[i].event.jd).toBeGreaterThanOrEqual(rows[i - 1].event.jd);
  });

  it('Fußzeile nennt die Genauigkeitsgrenzen', () => {
    expect(EVENTS_FOOTER).toMatch(/±3 min/);
    expect(EVENTS_FOOTER).toMatch(/±0,2 d/);
    expect(EVENTS_FOOTER).toMatch(/±0,5 d/);
  });

  it('leer außerhalb des Modellbereichs', () => {
    expect(emptyText(jd('2100-01-01T00:00:00Z'))).toBe('Außerhalb des Modellbereichs (1800–2050)');
    expect(emptyText(jd('2050-06-01T00:00:00Z'))).toMatch(/Keine weiteren/);
  });
});

describe('jumpFor', () => {
  it('Finsternis: −6 h, 1 Stunde/s, Erde', () => {
    const e = ev('solar-eclipse', '2026-08-12T17:46:00Z', ['sun', 'moon'], { type: 'total' });
    expect(jumpFor(e)).toEqual({ jd: e.jd - 0.25, daysPerSecond: 1 / 24, focus: 'earth' });
    expect(jumpFor({ ...e, kind: 'lunar-eclipse' }).focus).toBe('earth');
  });
  it('Opposition: −3 d, 1 Tag/s, Planet', () => {
    const e = ev('opposition', '2025-01-16T02:00:00Z', ['mars']);
    expect(jumpFor(e)).toEqual({ jd: e.jd - 3, daysPerSecond: 1, focus: 'mars' });
  });
  it('Konjunktion: −3 d, 1 Tag/s, Erde', () => {
    const e = ev('conjunction', '2023-03-02T00:00:00Z', ['venus', 'jupiter']);
    expect(jumpFor(e)).toEqual({ jd: e.jd - 3, daysPerSecond: 1, focus: 'earth' });
  });
});

describe('needsRefresh', () => {
  const w = { fromJd: 1000, toJd: 1730.5, lastJd: 1500 };
  it('erstes Mal, Sprung', () => {
    expect(needsRefresh(null, 1000, false)).toBe(true);
    expect(needsRefresh(w, 1100, true)).toBe(true);
  });
  it('im Fenster vor dem letzten Ereignis: nein', () => {
    expect(needsRefresh(w, 1000, false)).toBe(false);
    expect(needsRefresh(w, 1500, false)).toBe(false);
  });
  it('überholt das letzte Ereignis oder läuft rückwärts aus dem Fenster: ja', () => {
    expect(needsRefresh(w, 1500.1, false)).toBe(true);
    expect(needsRefresh(w, 999.9, false)).toBe(true);
  });
  it('leere Liste: erst am Fensterende', () => {
    const empty = { fromJd: 1000, toJd: 1730.5, lastJd: null };
    expect(needsRefresh(empty, 1700, false)).toBe(false);
    expect(needsRefresh(empty, 1731, false)).toBe(true);
  });
});
