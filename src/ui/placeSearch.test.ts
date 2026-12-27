import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isTimeZone } from './homebase';
import { createPlaceSearch, loadPlaces, parsePlaces, placeKey, searchPlaces, type Place, type PlaceFile } from './placeSearch';

const json = readFileSync('public/data/sky/places.json');
const places = parsePlaces(JSON.parse(json.toString()) as PlaceFile);
const names = (query: string) => searchPlaces(query, places).map((p) => p.name);

afterEach(() => vi.unstubAllGlobals());

describe('Ortsliste (Datei)', () => {
  it('≤ 60 KB gzip', () => {
    expect(gzipSync(json).length).toBeLessThanOrEqual(60 * 1024);
  });

  it('Anzeigenamen eindeutig, Zeitzonen von Intl akzeptiert, Koordinaten gültig', () => {
    expect(new Set(places.map((p) => p.name)).size).toBe(places.length);
    for (const tz of new Set(places.map((p) => p.tz))) expect(isTimeZone(tz), tz).toBe(true);
    for (const p of places) expect(Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180, p.name).toBe(true);
  });

  it('AT/LI/DE/CH in der Zone des Landes, auch an der Grenze; Juárez', () => {
    const zones: Record<string, string> = { AT: 'Europe/Vienna', LI: 'Europe/Vaduz', DE: 'Europe/Berlin', CH: 'Europe/Zurich' };
    for (const p of places) if (p.country in zones) expect(p.tz, p.name).toBe(zones[p.country]);
    expect(places.find((p) => p.name === 'Juárez')?.tz).toBe('America/Ciudad_Juarez');
  });

  it('enthält Vaduz', () => {
    expect(places.find((p) => p.name === 'Vaduz')).toMatchObject({ country: 'LI', tz: 'Europe/Vaduz' });
  });
});

describe('Suche', () => {
  it('deutsche und GeoNames-Schreibweise, ohne Diakritika', () => {
    for (const q of ['wien', 'WIEN', 'vienna']) expect(names(q)[0], q).toBe('Wien');
    for (const q of ['münchen', 'munchen', 'munich']) expect(names(q)[0], q).toBe('München');
  });

  it('„St.“ = „Sankt“', () => {
    for (const q of ['st. pölten', 'St Pölten', 'sankt pölten', 'st.pölten']) expect(names(q)[0], q).toBe('Sankt Pölten');
    expect(names('st. p').slice(0, 2)).toEqual(['Sankt Petersburg', 'Sankt Pölten']); // nach Einwohnern
    expect(placeKey('Klein St. Paul')).toBe('klein sankt paul');
    expect(placeKey('Steyr')).toBe('steyr');
  });

  it('Präfix vor Teilstring, dann Einwohner, höchstens 8', () => {
    const hits = names('wien');
    expect(hits.slice(0, 3)).toEqual(['Wien', 'Wiener Neustadt', 'Wiener Neudorf']);
    expect(hits.length).toBeLessThanOrEqual(8);
    const small: Place[] = ['Oberort', 'Ortnerdorf', 'Ort'].map((name) => ({ name, country: 'AT', lat: 0, lon: 0, tz: 'UTC', keys: [placeKey(name)] }));
    expect(searchPlaces('ort', small).map((p) => p.name)).toEqual(['Ortnerdorf', 'Ort', 'Oberort']);
    expect(searchPlaces('a', places)).toHaveLength(8);
  });

  it('leer und ohne Treffer', () => {
    expect(names('  ')).toEqual([]);
    expect(names('xqzv')).toEqual([]);
  });
});

/** Gerade genug DOM für das Suchfeld */
function fakeDocument() {
  const all: FakeElement[] = [];
  return {
    all,
    createElement: (tag: string) => {
      const listeners = new Map<string, (e: unknown) => void>();
      const element: FakeElement = {
        tag,
        textContent: '',
        value: '',
        children: [],
        append: () => {},
        replaceChildren: (...children: FakeElement[]) => void (element.children = children),
        setAttribute: () => {},
        classList: { toggle: () => {} },
        addEventListener: (type: string, run: (e: unknown) => void) => void listeners.set(type, run),
        fire: (type, event = {}) => listeners.get(type)!({ preventDefault: () => {}, ...event }),
      };
      all.push(element);
      return element;
    },
  };
}
interface FakeElement {
  tag: string;
  textContent: string;
  value: string;
  children: FakeElement[];
  append(): void;
  replaceChildren(...children: FakeElement[]): void;
  setAttribute(): void;
  classList: { toggle(): void };
  addEventListener(type: string, run: (e: unknown) => void): void;
  fire(type: string, event?: object): void;
}

describe('Suchfeld', () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  function setup(load: () => Promise<Place[]>) {
    const doc = fakeDocument();
    vi.stubGlobal('document', doc);
    const pick = vi.fn();
    const search = createPlaceSearch(pick, load);
    const input = doc.all.find((e) => e.tag === 'input')!;
    const [, list, status] = doc.all.filter((e) => e.tag === 'div'); // Wurzel, Treffer, Status
    const type = (text: string) => {
      input.value = text;
      input.fire('input');
    };
    const press = (key: string) => input.fire('keydown', { key });
    return { search, input, list, status, pick, type, press };
  }

  it('lädt einmal, sucht schon Getipptes nach, ↓ und Enter wählen', async () => {
    const load = vi.fn(() => Promise.resolve(places));
    const t = setup(load);
    t.search.load();
    t.type('wien');
    t.search.load();
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
    expect(t.list.children[0].textContent).toBe('Wien');
    t.press('ArrowDown');
    t.press('Enter');
    expect(t.pick.mock.calls[0][0]).toMatchObject({ name: 'Wiener Neustadt' });
    expect([t.input.value, t.list.children.length]).toEqual(['', 0]);
  });

  it('Ladefehler: Hinweis, der nächste Versuch lädt neu', async () => {
    const load = vi.fn<() => Promise<Place[]>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(places);
    const t = setup(load);
    t.search.load();
    await settle();
    expect(t.status.textContent).toContain('Ortsliste nicht geladen');
    t.type('wien');
    expect(t.status.textContent).toContain('Ortsliste nicht geladen');
    t.search.load();
    await settle();
    expect(t.list.children[0].textContent).toBe('Wien');
    expect(t.status.textContent).toBe('');
  });

  it('HTTP-Fehler ist ein Ladefehler', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, status: 404 })));
    await expect(loadPlaces()).rejects.toThrow('404');
  });
});
