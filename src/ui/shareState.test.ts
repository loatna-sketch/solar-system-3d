import { describe, expect, it } from 'vitest';
import { SPEEDS, jdFromShareT, nearestSpeed, parseShareState, shareSearch, shareTFromJd, type ShareContext, type ShareState, pendingMarkerFocus, slowedSpeed } from './shareState';

const ctx: ShareContext = {
  ids: new Set(['sun', 'earth', 'saturn', 'moon']),
  sandboxIds: new Set(['sun', 'earth', 'saturn']),
  solar: true,
  defaultSpeed: 'week',
};
const base: ShareState = { focus: null, t: null, speed: 'week', direction: 1, paused: false, real: false, sandbox: false, hide: new Set(), sky: false };
const roundtrip = (s: ShareState, c = ctx) => parseShareState(shareSearch(s, '', c.defaultSpeed), c);

describe('shareState', () => {
  it('Roundtrip für alle Parameter', () => {
    const full: ShareState = { focus: 'saturn', t: '2017-08-21T18:26:00Z', speed: 'year', direction: -1, paused: true, real: true, sandbox: false, hide: new Set(['moons', 'labels']), sky: true };
    expect(roundtrip(full)).toEqual(full);
    expect(roundtrip({ ...full, focus: 'asteroid:433' })).toEqual({ ...full, focus: 'asteroid:433' });
    expect(roundtrip({ ...full, focus: 'earth', sandbox: true })).toEqual({ ...full, focus: 'earth', sandbox: true, sky: false }); // Sandbox: kein Himmel
    expect(roundtrip({ ...base, t: '0001-01-01T00:00:00Z' }).t).toBe('0001-01-01T00:00:00Z');
  });

  it('Defaults → leere Query; quality und system bleiben', () => {
    expect(shareSearch(base, '', 'week')).toBe('');
    expect(shareSearch(base, '?quality=low&system=trappist1', 'week')).toBe('?quality=low&system=trappist1');
    expect(shareSearch({ ...base, focus: 'earth' }, '?quality=low&focus=sun&paused=1', 'week')).toBe('?quality=low&focus=earth');
    expect(shareSearch({ ...base, speed: 'day' }, '', 'week')).toBe('?speed=day');
    expect(shareSearch({ ...base, speed: 'day' }, '', 'day')).toBe('');
  });

  it('ungültige Werte fallen einzeln auf den Default zurück', () => {
    const s = parseShareState('?t=abc&speed=fast&focus=xyz&dir=2&paused=1&scale=real', ctx);
    expect(s).toEqual({ ...base, paused: true, real: true });
    expect(parseShareState('?t=99999-01-01', ctx).t).toBeNull();
    expect(parseShareState('?t=2017-02-30T00:00:00Z', ctx).t).toBeNull();
    expect(parseShareState('?t=2017-08-21', ctx).t).toBeNull();
    expect(parseShareState('?focus=asteroid:abc', ctx).focus).toBeNull();
  });

  it('Speed-Schlüssel ↔ Presets, je Richtung', () => {
    expect(SPEEDS).toHaveLength(7);
    for (const s of SPEEDS) {
      expect(nearestSpeed(s.daysPerSecond).key).toBe(s.key);
      for (const direction of [1, -1] as const) {
        const st = { ...base, speed: s.key, direction };
        expect(roundtrip(st)).toEqual(st);
      }
    }
  });

  it('Sandbox: Fokus außerhalb der Sandbox verworfen, im Exosystem ignoriert', () => {
    expect(parseShareState('?sandbox=1&focus=moon', ctx)).toEqual({ ...base, sandbox: true });
    expect(parseShareState('?sandbox=1&focus=asteroid:433', ctx).focus).toBeNull();
    expect(parseShareState('?sandbox=1&focus=earth', ctx).focus).toBe('earth');
    const exo = { ...ctx, solar: false };
    expect(parseShareState('?sandbox=1&focus=asteroid:433', exo)).toEqual(base);
  });

  it('hide: feste Reihenfolge, Komma lesbar, Unbekanntes und Duplikate, leer entfällt', () => {
    const hidden = parseShareState('?hide=comets,xyz,belt,comets', ctx).hide;
    expect([...hidden]).toEqual(['belt', 'comets']);
    expect(shareSearch({ ...base, hide: new Set(['comets', 'belt']) }, '', 'week')).toBe('?hide=belt,comets');
    expect(shareSearch({ ...base, hide: hidden }, '?quality=low&system=trappist-1&hide=moons', 'week')).toBe('?quality=low&system=trappist-1&hide=belt,comets');
    expect(shareSearch(base, '?quality=low&hide=xyz', 'week')).toBe('?quality=low');
    expect(parseShareState('?hide=hz,ghosts', { ...ctx, solar: false }).hide).toEqual(new Set(['hz', 'ghosts']));
  });

  it('view=sky: Roundtrip; ignoriert mit Sandbox und Exosystem', () => {
    expect(shareSearch({ ...base, sky: true }, '', 'week')).toBe('?view=sky');
    expect(parseShareState('?view=sky', ctx).sky).toBe(true);
    expect(parseShareState('?view=map', ctx).sky).toBe(false);
    expect(parseShareState('?view=sky&sandbox=1', ctx).sky).toBe(false);
    expect(parseShareState('?view=sky&system=trappist-1', { ...ctx, solar: false }).sky).toBe(false);
    expect(shareSearch(base, '?view=sky', 'week')).toBe('');
  });

  it('t: jd ↔ ISO auf Sekunden', () => {
    const jd = jdFromShareT('2017-08-21T18:26:00Z')!;
    expect(jd).toBeCloseTo(2457987.2680556, 6);
    expect(shareTFromJd(jd)).toBe('2017-08-21T18:26:00Z');
    expect(shareTFromJd(jdFromShareT('9999-12-31T23:59:59Z')!)).toBe('9999-12-31T23:59:59Z');
    expect(shareTFromJd(1e8)).toBeNull();
    expect(shareTFromJd(0)).toBeNull(); // Jahr −4712
  });
});

describe('pendingMarkerFocus (M14.3)', () => {
  const crafts = new Set(['voyager1']);
  const sats = new Set(['jwst']);
  it('`jwst` bleibt pending, bis Sonden und Satelliten geladen sind', () => {
    expect(pendingMarkerFocus('jwst', [null, null])).toBe('wait');
    expect(pendingMarkerFocus('jwst', [crafts, null])).toBe('wait'); // früher verwarf hier das Laden der Sonden
    expect(pendingMarkerFocus('jwst', [null, sats])).toBe('select');
    expect(pendingMarkerFocus('jwst', [crafts, sats])).toBe('select');
  });
  it('unbekannt: erst verwerfen, wenn alles geladen oder gescheitert (leer) ist', () => {
    expect(pendingMarkerFocus('nix', [new Set(), null])).toBe('wait');
    expect(pendingMarkerFocus('nix', [new Set(), new Set()])).toBe('drop');
  });
});

describe('„1 Minute/s“ und Bremsen (M14.5)', () => {
  const speed = (key: string) => SPEEDS.find((s) => s.key === key)!.daysPerSecond;
  const PERIOD = { iss: 1.549 / 24, hubble: 1.572 / 24, chandra: 63.5 / 24, tess: 329.8 / 24 };

  it('Stufe liegt zwischen Echtzeit und Stunde und steht im Link', () => {
    expect(SPEEDS.map((s) => s.key).slice(0, 3)).toEqual(['realtime', 'minute', 'hour']);
    expect(shareSearch({ ...base, speed: 'minute' }, '', 'week')).toBe('?speed=minute');
    expect(parseShareState('?speed=minute', ctx).speed).toBe('minute');
  });

  it('bremst auf höchstens 0,1 Umläufe je Sekunde', () => {
    expect(slowedSpeed(speed('week'), PERIOD.iss)).toBe(speed('minute'));
    expect(slowedSpeed(speed('week'), PERIOD.hubble)).toBe(speed('minute'));
    expect(slowedSpeed(speed('week'), PERIOD.chandra)).toBe(speed('hour'));
    expect(slowedSpeed(speed('week'), PERIOD.tess)).toBe(speed('day'));
  });

  it('beschleunigt nie', () => {
    expect(slowedSpeed(speed('realtime'), PERIOD.iss)).toBe(speed('realtime'));
    expect(slowedSpeed(speed('minute'), PERIOD.tess)).toBe(speed('minute'));
  });
});
