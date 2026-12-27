// Homebase (ADR 0013, M16.3): Standort im Browser. Er steht nie in URL, Konsole oder Fehlertexten und wird nirgends hingeschickt.
import { el } from './dom';
import { createPlaceSearch, type PlaceSearch } from './placeSearch';

export interface Homebase {
  v: 1;
  name: string;
  lat: number;
  lon: number;
  /** IANA-Zeitzone für die Ortszeit */
  tz: string;
}

export const HOMEBASE_KEY = 'homebase';

/** Beispielort, solange nichts gespeichert ist; wird selbst nie gespeichert */
export const EXAMPLE_HOMEBASE: Homebase = { v: 1, name: 'Wien (Beispiel)', lat: 48.21, lon: 16.37, tz: 'Europe/Vienna' };

/** Name eines selbst eingestellten Orts (sonst der aus der Ortsliste) */
const OWN_NAME = 'Homebase';

/** Auf 0,01° (≈ 1 km); `+ 0` macht aus −0 eine 0 */
export const roundCoordinate = (value: number): number => Math.round(value * 100) / 100 + 0;

/** Komma oder Punkt; `null` bei Unsinn oder außerhalb ±`max` */
export function parseCoordinate(text: string, max: number): number | null {
  const normalized = text.trim().replace(',', '.').replace('−', '-');
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const value = Number(normalized);
  return Math.abs(value) <= max ? value : null;
}

export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('de-AT', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function browserTimeZone(): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return tz && isTimeZone(tz) ? tz : 'UTC';
}

/** Gespeicherter Wert → Homebase; `null` bei ungültigem Inhalt oder anderer Version */
export function parseHomebase(json: string | null): Homebase | null {
  if (json === null) return null;
  try {
    const { v, name, lat, lon, tz } = JSON.parse(json) as Partial<Record<keyof Homebase, unknown>>;
    if (v !== 1 || typeof name !== 'string' || name === '' || typeof tz !== 'string' || !isTimeZone(tz)) return null;
    if (typeof lat !== 'number' || !(Math.abs(lat) <= 90) || typeof lon !== 'number' || !(Math.abs(lon) <= 180)) return null;
    return { v, name, lat: roundCoordinate(lat), lon: roundCoordinate(lon), tz };
  } catch {
    return null;
  }
}

export interface HomebaseStore {
  /** Gespeicherter Ort, sonst der Beispielort */
  readonly current: Homebase;
  /** `false`: nicht speicherbar, der Ort gilt nur bis zum Neuladen */
  save(lat: number, lon: number, tz: string, name?: string): boolean;
  /** `false`: der Speicher ist gesperrt */
  remove(): boolean;
}

/** `storage` als Funktion: schon der Zugriff auf `window.localStorage` kann werfen */
export function createHomebaseStore(storage: () => Storage): HomebaseStore {
  const attempt = (action: (s: Storage) => void): boolean => {
    try {
      action(storage());
      return true;
    } catch {
      return false;
    }
  };
  let current = EXAMPLE_HOMEBASE;
  attempt((s) => (current = parseHomebase(s.getItem(HOMEBASE_KEY)) ?? EXAMPLE_HOMEBASE));
  return {
    get current() {
      return current;
    },
    save(lat, lon, tz, name = OWN_NAME) {
      current = { v: 1, name, lat: roundCoordinate(lat), lon: roundCoordinate(lon), tz };
      return attempt((s) => s.setItem(HOMEBASE_KEY, JSON.stringify(current)));
    },
    remove() {
      current = EXAMPLE_HOMEBASE;
      return attempt((s) => s.removeItem(HOMEBASE_KEY));
    },
  };
}

/** Position vom Browser; nur aus einem Klick heraus aufrufen. Die Fehlertexte sind fest (ohne Ort). */
export function locate(geolocation: Geolocation | undefined): Promise<{ lat: number; lon: number }> {
  return new Promise((resolve, reject) => {
    const unavailable = () => reject(new Error('Standort nicht verfügbar.'));
    if (!geolocation) return unavailable();
    geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: roundCoordinate(coords.latitude), lon: roundCoordinate(coords.longitude) }),
      (error) => (error.code === 1 ? reject(new Error('Standortzugriff abgelehnt.')) : unavailable()),
      { timeout: 10_000 },
    );
  });
}

const degrees = (value: number): string => Math.abs(value).toFixed(2).replace('.', ',');

/** „48,21° N · 16,37° O“ */
export const formatSite = ({ lat, lon }: { lat: number; lon: number }): string =>
  `${degrees(lat)}° ${lat < 0 ? 'S' : 'N'} · ${degrees(lon)}° ${lon < 0 ? 'W' : 'O'}`;

export interface HomebaseForm {
  readonly element: HTMLFormElement;
  /** „Ort ändern“: klappt das Formular auf und zu */
  readonly button: HTMLButtonElement;
  /** Offen und sichtbar (am Handy kann das Panel eingeklappt sein) */
  isOpen(): boolean;
  close(): void;
}

/** Formular im Himmels-Panel; `onChange` nach „Speichern“ und „Löschen“ */
export function createHomebaseForm(
  store: HomebaseStore,
  onChange: () => void,
  createSearch: (onPick: Parameters<typeof createPlaceSearch>[0]) => PlaceSearch = createPlaceSearch,
): HomebaseForm {
  // ohne `name`-Attribute: auch ein nativer Submit brächte den Ort nicht in die URL
  const form = el('form', { id: 'homebase-form', hidden: true, noValidate: true, autocomplete: 'off' });
  const field = (label: string) => {
    const input = el('input', { type: 'text', spellcheck: false });
    const wrapper = el('label', { textContent: label });
    wrapper.append(input);
    form.append(wrapper);
    return input;
  };
  const lat = field('Breite (Nord +)');
  const lon = field('Länge (Ost +)');
  const here = el('button', { type: 'button', textContent: 'Standort verwenden' });
  const save = el('button', { type: 'submit', textContent: 'Speichern' });
  const remove = el('button', { type: 'button', textContent: 'Löschen' });
  const row = el('div', { className: 'tc-row' });
  row.append(save, remove);
  const status = el('div', { className: 'tc-warning' });
  status.setAttribute('role', 'status');
  /** Name und Zeitzone aus Ortsliste oder Speicher: gelten, solange die Koordinaten dazu passen */
  let picked: { name: string; lat: number; lon: number; tz: string } | null = null;
  const search = createSearch((place) => {
    reset();
    picked = place;
    fill(place);
    status.textContent = `${place.name} – mit „Speichern“ bestätigen.`;
    save.focus();
  });
  form.prepend(search.element);
  form.append(here, row, status, el('small', { textContent: 'Bleibt in diesem Browser, wird nie gesendet.' }));

  const button = el('button', { type: 'button', textContent: 'Ort ändern' });
  button.setAttribute('aria-controls', 'homebase-form');
  const setOpen = (open: boolean) => {
    form.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  };
  setOpen(false);

  /** eine späte Antwort der Geolocation darf nichts mehr überschreiben */
  let request = 0;
  const reset = () => {
    request++;
    here.disabled = false;
    status.textContent = '';
  };
  const fill = (site: { lat: number; lon: number } | null) => {
    lat.value = site ? String(site.lat).replace('.', ',') : '';
    lon.value = site ? String(site.lon).replace('.', ',') : '';
  };
  const close = () => {
    reset();
    setOpen(false);
  };

  button.addEventListener('click', () => {
    button.blur();
    if (!form.hidden) return close();
    reset();
    search.clear();
    search.load();
    picked = store.current === EXAMPLE_HOMEBASE ? null : store.current;
    fill(picked);
    setOpen(true);
  });
  here.addEventListener('click', () => {
    here.blur();
    reset();
    const mine = request;
    here.disabled = true;
    status.textContent = 'Standort wird ermittelt …';
    locate(navigator.geolocation).then(
      (site) => {
        if (mine !== request) return;
        reset();
        picked = null;
        fill(site);
        status.textContent = 'Übernommen – mit „Speichern“ bestätigen.';
      },
      (error: Error) => {
        if (mine !== request) return;
        reset();
        status.textContent = error.message;
      },
    );
  });
  // gehaltenes Enter aus der Trefferliste darf nicht gleich „Speichern“ auslösen
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.repeat) e.preventDefault();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    reset();
    const [a, o] = [parseCoordinate(lat.value, 90), parseCoordinate(lon.value, 180)];
    if (a === null || o === null) {
      status.textContent = a === null ? 'Breite: Zahl von −90 bis 90.' : 'Länge: Zahl von −180 bis 180.';
      return;
    }
    const known = picked && picked.lat === roundCoordinate(a) && picked.lon === roundCoordinate(o) ? picked : null;
    const stored = store.save(a, o, known?.tz ?? browserTimeZone(), known?.name);
    onChange();
    if (stored) close();
    else status.textContent = 'Speicher gesperrt: gilt nur bis zum Neuladen.';
  });
  remove.addEventListener('click', () => {
    remove.blur();
    reset();
    const removed = store.remove();
    picked = null;
    fill(null);
    onChange();
    status.textContent = removed ? 'Gelöscht.' : 'Speicher gesperrt: nicht gelöscht.';
  });

  return {
    element: form,
    button,
    isOpen: () => !form.hidden && form.getClientRects().length > 0,
    close,
  };
}
