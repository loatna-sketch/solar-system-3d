// Ortsliste mit Suche (ADR 0013, M16.4). Die Liste (scripts/build-places.mjs) lädt erst beim Öffnen des Formulars.
import { MAX_HITS, moveHighlight, normalize, searchKey } from './bodySearch';
import { el } from './dom';

export interface Place {
  /** eindeutiger Anzeigename */
  name: string;
  /** ISO 3166-1 */
  country: string;
  lat: number;
  lon: number;
  /** IANA-Zeitzone */
  tz: string;
  /** Suchschlüssel: Anzeigename und ggf. die Schreibweise aus GeoNames („Vienna“) */
  keys: string[];
}

export interface PlaceFile {
  tz: string[];
  places: [name: string, country: string, lat: number, lon: number, tz: number, thousands: number, alias?: string][];
}

/** Wie `normalize`, dazu „St.“ und „St “ = „Sankt “ */
export const placeKey = (text: string): string => normalize(text).replace(/(^|[\s-])st(\.\s*|\s+)/g, '$1sankt ').trim();

/** Die Reihenfolge der Datei (Einwohner absteigend) bleibt */
export const parsePlaces = ({ tz, places }: PlaceFile): Place[] =>
  places.map(([name, country, lat, lon, zone, , alias]) => ({
    name,
    country,
    lat,
    lon,
    tz: tz[zone],
    keys: (alias ? [name, alias] : [name]).map(placeKey),
  }));

/** Präfix-Treffer vor Teilstring-Treffern, darin nach Einwohnern; höchstens `limit` */
export function searchPlaces(query: string, places: Place[], limit = MAX_HITS): Place[] {
  const q = placeKey(query);
  if (!q) return [];
  const prefix: Place[] = [];
  const partial: Place[] = [];
  for (const place of places) {
    if (place.keys.some((k) => k.startsWith(q))) prefix.push(place);
    else if (partial.length < limit && place.keys.some((k) => k.includes(q))) partial.push(place);
    if (prefix.length === limit) break;
  }
  return [...prefix, ...partial].slice(0, limit);
}

export async function loadPlaces(): Promise<Place[]> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/sky/places.json`);
  if (!response.ok) throw new Error(`Ortsliste: HTTP ${response.status}`);
  return parsePlaces((await response.json()) as PlaceFile);
}

export interface PlaceSearch {
  readonly element: HTMLDivElement;
  /** Lädt die Liste einmal; nach einem Fehler versucht es der nächste Aufruf erneut */
  load(): void;
  /** Eingabe und Treffer leeren */
  clear(): void;
}

export function createPlaceSearch(onPick: (place: Place) => void, fetchPlaces = loadPlaces): PlaceSearch {
  const element = el('div', { id: 'place-search' });
  const input = el('input', { type: 'search', spellcheck: false, autocomplete: 'off', placeholder: 'z. B. Graz' });
  const label = el('label', { textContent: 'Ort suchen' });
  label.append(input);
  const list = el('div', { id: 'place-hits' });
  const status = el('div', { className: 'tc-warning' });
  status.setAttribute('role', 'status');
  element.append(label, list, status);

  let places: Place[] | null = null;
  let loading = false;
  let hits: Place[] = [];
  let highlight = 0;

  const choose = (place: Place) => {
    clear();
    onPick(place);
  };
  const render = () => {
    list.replaceChildren(
      ...hits.map((place, i) => {
        const text = place.country === 'AT' ? place.name : `${place.name} · ${place.country}`;
        const button = el('button', { type: 'button', textContent: text, tabIndex: -1 });
        button.classList.toggle('hit-highlight', i === highlight);
        button.addEventListener('mousedown', (e) => e.preventDefault());
        button.addEventListener('click', () => choose(place));
        return button;
      }),
    );
    if (places) status.textContent = input.value.trim() && hits.length === 0 ? 'Kein Ort gefunden.' : '';
  };
  const search = () => {
    hits = places ? searchPlaces(input.value, places) : [];
    highlight = 0;
    render();
  };
  const clear = () => {
    input.value = '';
    search();
  };
  const load = () => {
    if (places || loading) return;
    loading = true;
    status.textContent = 'Ortsliste lädt …';
    fetchPlaces().then(
      (result) => {
        loading = false;
        places = result;
        search(); // schon Getipptes gleich suchen
      },
      () => {
        loading = false;
        status.textContent = 'Ortsliste nicht geladen – Koordinaten gehen trotzdem.';
      },
    );
  };

  input.addEventListener('input', search);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') e.preventDefault(); // sonst speichert Enter das Formular
    const action = searchKey(e.key, hits.length);
    if (action?.type === 'choose') choose(hits[highlight]);
    else if (action?.type === 'move') {
      e.preventDefault();
      highlight = moveHighlight(highlight, action.dir, hits.length);
      render();
    }
  });

  return { element, load, clear };
}
