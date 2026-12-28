import { afterEach, describe, expect, it, vi } from 'vitest';
import { createScaleTransition } from '../scaleTransition';
import { createClock } from '../sim/clock';
import { goHome, initialState } from './home';
import { EXAMPLE_HOMEBASE, HOMEBASE_KEY, browserTimeZone, createHomebaseForm, createHomebaseStore, formatSite, locate, parseCoordinate, parseHomebase } from './homebase';
import type { Place } from './placeSearch';
import { shareSearch, type ShareContext } from './shareState';
import { backToStart } from './skyPanel';

function fakeStorage(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [[HOMEBASE_KEY, initial]]);
  return {
    data,
    getItem: vi.fn((k: string) => data.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => void data.set(k, v)),
    removeItem: vi.fn((k: string) => void data.delete(k)),
  };
}
const store = (s: ReturnType<typeof fakeStorage>) => createHomebaseStore(() => s as unknown as Storage);
const stored = (extra: object) => JSON.stringify({ v: 1, name: 'Homebase', lat: -33.93, lon: 18.48, tz: 'Africa/Johannesburg', ...extra });

afterEach(() => vi.unstubAllGlobals());

describe('Speicher', () => {
  it('Roundtrip mit Rundung auf 0,01°; Löschen entfernt den Schlüssel', () => {
    const s = fakeStorage();
    expect(store(s).current).toBe(EXAMPLE_HOMEBASE);
    expect(s.data.size).toBe(0); // der Beispielort wird nicht gespeichert
    expect(store(s).save(47.07123, -0.004, 'Europe/London')).toBe(true);
    const next = store(s);
    expect(next.current).toEqual({ v: 1, name: 'Homebase', lat: 47.07, lon: 0, tz: 'Europe/London' });
    expect(next.remove()).toBe(true);
    expect([next.current, s.data.size]).toEqual([EXAMPLE_HOMEBASE, 0]);
  });

  it.each([
    ['kein JSON', '{'],
    ['null', 'null'],
    ['Zahl', '7'],
    ['falsche Version', stored({ v: 2 })],
    ['Breite außerhalb', stored({ lat: 90.1 })],
    ['Länge außerhalb', stored({ lon: -180.5 })],
    ['Breite als Text', stored({ lat: '48' })],
    ['Länge fehlt', stored({ lon: undefined })],
    ['ohne Name', stored({ name: '' })],
    ['unbekannte Zeitzone', stored({ tz: 'Mars/Olympus' })],
  ])('%s → Beispielort', (_name, json) => {
    expect(parseHomebase(json)).toBeNull();
    expect(store(fakeStorage(json)).current).toBe(EXAMPLE_HOMEBASE);
  });

  it('Grenzen sind gültig', () => {
    expect(parseHomebase(stored({ lat: -90, lon: 180 }))).toMatchObject({ lat: -90, lon: 180 });
  });

  it('gesperrter Speicher: Beispielort, „Speichern“ gilt nur für die Sitzung', () => {
    const blocked = createHomebaseStore(() => {
      throw new Error('SecurityError');
    });
    expect(blocked.current).toBe(EXAMPLE_HOMEBASE);
    expect(blocked.save(10, 20, 'UTC')).toBe(false);
    expect(blocked.current).toMatchObject({ lat: 10, lon: 20 });
    expect(blocked.remove()).toBe(false);
    expect(blocked.current).toBe(EXAMPLE_HOMEBASE);
  });
});

describe('parseCoordinate', () => {
  it('Komma oder Punkt, Vorzeichen, Grenzen', () => {
    expect(parseCoordinate(' 48,21 ', 90)).toBe(48.21);
    expect(parseCoordinate('48.21', 90)).toBe(48.21);
    expect(parseCoordinate('-33,9', 90)).toBe(-33.9);
    expect(parseCoordinate('−33,9', 90)).toBe(-33.9);
    expect(parseCoordinate('+90', 90)).toBe(90);
    expect(parseCoordinate('180', 180)).toBe(180);
    for (const bad of ['', ' ', '90,1', '-181', '1,2,3', '48° N', '1e1', 'NaN', 'Infinity', '0x10']) {
      expect(parseCoordinate(bad, 90), bad).toBeNull();
    }
  });

  it('formatSite', () => {
    expect(formatSite(EXAMPLE_HOMEBASE)).toBe('48,21° N · 16,37° O');
    expect(formatSite({ lat: -33.9, lon: -70 })).toBe('33,90° S · 70,00° W');
  });
});

describe('Geolocation', () => {
  const geolocation = (run: (ok: PositionCallback, fail: PositionErrorCallback) => void) => ({
    getCurrentPosition: vi.fn(run),
  });

  it('wird beim Laden, Speichern und Löschen nie gefragt', () => {
    const g = geolocation(() => {});
    vi.stubGlobal('navigator', { geolocation: g });
    const s = store(fakeStorage(stored({})));
    s.save(1, 2, browserTimeZone());
    s.remove();
    expect(g.getCurrentPosition).not.toHaveBeenCalled();
  });

  it('liefert gerundete Koordinaten', async () => {
    const g = geolocation((ok) => ok({ coords: { latitude: 48.20849, longitude: 16.37208 } } as GeolocationPosition));
    await expect(locate(g as unknown as Geolocation)).resolves.toEqual({ lat: 48.21, lon: 16.37 });
  });

  it.each([
    [1, 'Standortzugriff abgelehnt.'],
    [2, 'Standort nicht verfügbar.'],
    [3, 'Standort nicht verfügbar.'],
  ])('Fehler %i: Text, der gespeicherte Ort bleibt', async (code, text) => {
    const s = fakeStorage(stored({}));
    const before = store(s).current;
    const g = geolocation((_ok, fail) => fail({ code } as GeolocationPositionError));
    await expect(locate(g as unknown as Geolocation)).rejects.toThrow(text);
    expect(store(s).current).toEqual(before);
    expect(s.setItem).not.toHaveBeenCalled();
  });

  it('ohne API', async () => {
    await expect(locate(undefined)).rejects.toThrow('Standort nicht verfügbar.');
  });
});

/** Gerade genug DOM für das Formular (Tests laufen ohne Browser) */
function fakeDocument() {
  const all: FakeElement[] = [];
  return {
    all,
    createElement: () => {
      const listeners = new Map<string, (e: unknown) => void>();
      const element = {
        textContent: '',
        value: '',
        hidden: false,
        disabled: false,
        append: () => {},
        prepend: () => {},
        replaceChildren: () => {},
        focus: () => {},
        classList: { toggle: () => {} },
        setAttribute: () => {},
        blur: () => {},
        getClientRects: () => [1],
        addEventListener: (type: string, run: (e: unknown) => void) => void listeners.set(type, run),
        fire: (type: string) => listeners.get(type)!({ preventDefault: () => {} }),
      };
      all.push(element);
      return element;
    },
  };
}
type FakeElement = { textContent: string; value: string; hidden: boolean; fire(type: string): void };

describe('Formular', () => {
  function setup() {
    const answers: { ok: PositionCallback; fail: PositionErrorCallback }[] = [];
    const getCurrentPosition = vi.fn((ok: PositionCallback, fail: PositionErrorCallback) => void answers.push({ ok, fail }));
    const doc = fakeDocument();
    vi.stubGlobal('document', doc);
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } });
    const s = fakeStorage(stored({}));
    let pick!: (place: Place) => void;
    const search = { element: {} as HTMLDivElement, load: vi.fn(), clear: vi.fn() };
    const form = createHomebaseForm(store(s), () => {}, (onPick) => ((pick = onPick), search));
    const submit = () => doc.all[0].fire('submit');
    const byText = (text: string) => doc.all.find((e) => e.textContent === text)!;
    const fields = () => doc.all.filter((e) => e.value !== '').map((e) => e.value);
    const open = () => (form.button as unknown as FakeElement).fire('click');
    const here = () => byText('Standort verwenden').fire('click');
    return { s, form, answers, getCurrentPosition, byText, fields, open, here, doc, search, submit, pick: (p: Place) => pick(p) };
  }
  const position = { coords: { latitude: 47.0707, longitude: 15.4395 } } as GeolocationPosition;
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it('fragt die Geolocation nur beim Klick auf „Standort verwenden“; Übernahme speichert nicht', async () => {
    const t = setup();
    t.open();
    expect(t.fields()).toEqual(['-33,93', '18,48']);
    expect(t.getCurrentPosition).not.toHaveBeenCalled();
    t.here();
    expect(t.getCurrentPosition).toHaveBeenCalledTimes(1);
    t.answers[0].ok(position);
    await settle();
    expect(t.fields()).toEqual(['47,07', '15,44']);
    expect(t.s.setItem).not.toHaveBeenCalled();
  });

  it('Ablehnung: Text, Felder und gespeicherter Ort bleiben', async () => {
    const t = setup();
    t.open();
    t.here();
    t.answers[0].fail({ code: 1 } as GeolocationPositionError);
    await settle();
    expect(t.doc.all.some((e) => e.textContent === 'Standortzugriff abgelehnt.')).toBe(true);
    expect(t.fields()).toEqual(['-33,93', '18,48']);
    expect(t.s.data.get(HOMEBASE_KEY)).toBe(stored({}));
  });

  const graz: Place = { name: 'Graz', country: 'AT', lat: 47.07, lon: 15.45, tz: 'Europe/Vienna', keys: ['graz'] };
  const saved = (s: ReturnType<typeof fakeStorage>) => JSON.parse(s.data.get(HOMEBASE_KEY)!);

  it('Öffnen lädt die Ortsliste; ein Treffer füllt die Felder und wird erst mit „Speichern“ übernommen', () => {
    const t = setup();
    expect(t.search.load).not.toHaveBeenCalled();
    t.open();
    expect(t.search.load).toHaveBeenCalledTimes(1);
    t.pick(graz);
    expect(t.fields()).toEqual(['47,07', '15,45']);
    expect(t.s.setItem).not.toHaveBeenCalled();
    t.submit();
    expect(saved(t.s)).toEqual({ v: 1, name: 'Graz', lat: 47.07, lon: 15.45, tz: 'Europe/Vienna' });
  });

  it('geänderte Koordinaten verlieren Name und Zeitzone des Treffers', () => {
    const t = setup();
    t.open();
    t.pick(graz);
    t.doc.all.find((e) => e.value === '47,07')!.value = '10';
    t.submit();
    expect(saved(t.s)).toMatchObject({ name: 'Homebase', lat: 10, tz: browserTimeZone() });
  });

  it('erneutes Speichern ohne Änderung behält Name und Zeitzone', () => {
    const t = setup();
    t.open();
    t.submit();
    expect(saved(t.s)).toEqual(JSON.parse(stored({})));
  });

  it('„Heimatort“ bei offenem Formular: Eingaben verworfen, nichts gespeichert, neu geöffnet steht der gespeicherte Ort', () => {
    const t = setup();
    t.open();
    t.doc.all.find((e) => e.value === '-33,93')!.value = '4';
    backToStart(true, t.form, null, EXAMPLE_HOMEBASE);
    expect(t.form.isOpen()).toBe(false);
    expect(t.s.setItem).not.toHaveBeenCalled();
    t.open();
    expect(t.fields()).toEqual(['-33,93', '18,48']);
    expect(t.search.clear).toHaveBeenCalledTimes(2);
  });

  it('späte Antwort nach dem Schließen überschreibt nichts', async () => {
    const t = setup();
    t.open();
    t.here();
    t.form.close();
    t.answers[0].ok(position);
    await settle();
    expect(t.fields()).toEqual(['-33,93', '18,48']);
  });
});

describe('der Ort bleibt im Browser', () => {
  const solar: ShareContext = { ids: new Set(['sun', 'earth']), sandboxIds: new Set(), solar: true, defaultSpeed: 'week' };

  it('„Home“ lässt den Schlüssel stehen', () => {
    const s = fakeStorage(stored({}));
    vi.stubGlobal('localStorage', s);
    const noop = () => {};
    goHome(
      {
        clock: createClock(2461400, 7),
        scale: createScaleTransition(2),
        setSpeed: noop,
        showScale: noop,
        setSandbox: noop,
        setSky: noop,
        setHidden: noop,
        onTimeJump: noop,
        select: noop,
        resetUi: noop,
        syncUrl: noop,
      },
      initialState(solar, 2461500),
    );
    expect(s.data.get(HOMEBASE_KEY)).toBe(stored({}));
    expect(s.setItem).not.toHaveBeenCalled();
    expect(s.removeItem).not.toHaveBeenCalled();
  });

  it('der Teilen-Link nennt den Himmel, nie den Ort', () => {
    const search = shareSearch({ ...initialState(solar, 2461500), sky: true }, '', solar.defaultSpeed);
    expect(search).toBe('?view=sky');
  });
});
