// Himmel ein/aus (ADR 0013, M16.2): Tastenfilter, Tempo, Knopf und Panel. Die Ansicht selbst (sky/) lädt erst beim Einschalten.
import type { SkyView } from '../sky/skyView';
import type { Clock } from '../sim/clock';
import { el } from './dom';
import { formatLocalTime } from './format';
import { createHomebaseForm, formatSite, type Homebase, type HomebaseForm, type HomebaseStore } from './homebase';
import { createSkyList, type SkyPosition } from './skyList';

/** Schnellste Stufe im Himmel („1 Stunde/s“): darüber würde er flackern */
export const SKY_MAX_RATE = 1 / 24;
/** Höchstes Tempo beim Einschalten durch den User (Echtzeit: der Himmel von jetzt bleibt es auch) */
export const SKY_ENTER_RATE = 1 / 86_400;
/** Höchstes Tempo nach einem Ereignis-Sprung im Himmel („1 Minute/s“, M16.9) */
export const SKY_EVENT_RATE = 1 / 1440;

/** Tempo beim Einschalten; ein Link (`byUser = false`) wird nur auf die schnellste Stufe begrenzt */
export const skyRate = (rate: number, byUser: boolean): number => Math.min(rate, byUser ? SKY_ENTER_RATE : SKY_MAX_RATE);

export type SkyKeyAction = 'pass' | 'block' | 'toggle' | 'closeForm';

/**
 * Trennung von der Weltraumansicht: Im Himmel erreichen nur Leertaste und `Pos1` die übrigen Tastenkürzel, `V`/`Esc` schalten aus.
 * `inField`: Eingabefeld oder Auswahlliste, dort bleiben die Tasten unberührt (außer `Esc`).
 */
export function skyKey(
  e: { key: string; code: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; repeat: boolean },
  on: boolean,
  inField: boolean,
  formOpen = false,
): SkyKeyAction {
  // Gehaltenes `Esc` nach dem Ausschalten darf im Weltraum nicht zur Übersicht springen
  // `Esc` schließt zuerst ein offenes Formular, dann den Himmel
  if (e.key === 'Escape') return e.repeat ? 'block' : !on ? 'pass' : formOpen ? 'closeForm' : 'toggle';
  if (inField || e.ctrlKey || e.metaKey || e.altKey) return 'pass';
  if (e.key === 'v' || e.key === 'V') return !e.repeat ? 'toggle' : on ? 'block' : 'pass';
  if (!on || e.code === 'Space' || e.key === 'Home') return 'pass';
  return 'block';
}

export interface SkyViewHandle {
  show(): void;
  hide(): void;
}

export interface SkyHost<V extends SkyViewHandle> {
  clock: Clock;
  /** aktuelle Zeit als Julianisches Datum */
  now(): number;
  setSpeed(daysPerSecond: number): void;
  /** `null` = alle Stufen wählbar */
  setMaxSpeed(daysPerSecond: number | null): void;
  /** `false` in Sandbox und Exosystem */
  available(): boolean;
  load(): Promise<V>;
  /** Oberfläche umschalten; `view` ist schon sichtbar bzw. verborgen */
  switched(on: boolean, byUser: boolean): void;
  /** Gewünschter Zustand geändert (Knopf, Link) */
  wanted(on: boolean): void;
  failed(error: unknown): void;
}

export interface SkyMode<V> {
  /** Gewünscht, auch während des Ladens (steht so im Link) */
  readonly on: boolean;
  /** Sichtbare Ansicht; `null` = Weltraum */
  readonly view: V | null;
  set(on: boolean, byUser?: boolean): void;
}

export function createSkyMode<V extends SkyViewHandle>(host: SkyHost<V>): SkyMode<V> {
  let on = false;
  let byUser = true;
  let active: V | null = null;
  let loading: Promise<V> | null = null;
  let previousRate = 0;

  const enter = (view: V) => {
    if (!on || active) return; // inzwischen wieder ausgeschaltet
    active = view;
    // Die Weltraumansicht läuft mit Wochen je Sekunde davon: Wer den Himmel einschaltet, will den von jetzt sehen.
    // Eine pausierte Uhr ist bewusst gestellt und bleibt, ebenso die Zeit eines Links.
    if (byUser && !host.clock.paused) host.clock.jd = host.now();
    view.show();
    host.switched(true, byUser);
  };
  // Tempo schon beim Anfordern: ein Link liefe sonst während des Ladens mit hohem Tempo davon
  const slowDown = (user: boolean) => {
    previousRate = host.clock.rate;
    host.setMaxSpeed(SKY_MAX_RATE);
    host.setSpeed(skyRate(previousRate, user));
  };
  const restoreSpeed = () => {
    host.setMaxSpeed(null);
    host.setSpeed(previousRate);
  };

  return {
    get on() {
      return on;
    },
    get view() {
      return active;
    },
    set(next, user = true) {
      if (next === on || (next && !host.available())) return;
      on = next;
      byUser = user;
      host.wanted(on);
      if (on) {
        slowDown(user);
        loading ??= host.load();
        loading.then(enter, (error: unknown) => {
          loading = null; // nächster Versuch lädt neu
          if (!on) return;
          on = false;
          restoreSpeed();
          host.wanted(false);
          host.failed(error);
        });
      } else {
        restoreSpeed();
        if (!active) return;
        active.hide();
        active = null;
        host.switched(false, user);
      }
    },
  };
}

/**
 * „Süden“ (nur der Blick) und „Heimatort“ (`home`: dazu der Ort; ein offenes Formular schließt sich ohne zu speichern), M16.12.
 * `view` = `null` im Weltraum oder solange der Himmel lädt.
 */
export function backToStart(
  home: boolean,
  form: Pick<HomebaseForm, 'close'>,
  view: Pick<SkyView, 'setSite' | 'resetLook'> | null,
  site: Homebase,
): void {
  if (home) {
    form.close();
    view?.setSite(site); // vor dem Blick: die Halbkugel bestimmt die Richtung
  }
  view?.resetLook();
}

/** Folgt in einem Scrollbereich unten noch Inhalt? 2 px Toleranz: bei Zoom sind die Maße gebrochen, `scrollTop` endet dann knapp davor. */
export const hasMoreBelow = (scrollTop: number, scrollHeight: number, clientHeight: number): boolean =>
  scrollHeight - clientHeight - scrollTop > 2;

/** Schalter im Himmels-Panel, in dieser Reihenfolge */
export const SKY_SWITCHES = [
  ['constellations', 'Sternbilder'],
  ['ecliptic', 'Ekliptik'],
  ['deepSky', 'Deep-Sky'],
  ['polaris', 'Polarstern'],
  ['atmosphere', 'Atmosphäre'],
] as const;

export type SkySwitches = Record<(typeof SKY_SWITCHES)[number][0], boolean>;

const allOn = () => Object.fromEntries(SKY_SWITCHES.map(([key]) => [key, true])) as SkySwitches;

/** Beim Start alle an, wird nicht gespeichert; `reset` = „Home“ */
export function createSkySwitches(onChange: (values: Readonly<SkySwitches>) => void = () => {}): {
  readonly values: Readonly<SkySwitches>;
  set(key: keyof SkySwitches, on: boolean): void;
  reset(): void;
} {
  const values = allOn();
  return {
    values,
    set(key, on) {
      values[key] = on;
      onChange(values);
    },
    reset() {
      Object.assign(values, allOn());
      onChange(values);
    },
  };
}

export interface SkyPanel {
  setOn(on: boolean): void;
  /** Stand der Schalter */
  readonly switches: Readonly<SkySwitches>;
  /** „Home“: Schalter auf den Zustand des ersten Ladens */
  reset(): void;
  /** Aus in der Sandbox */
  setEnabled(enabled: boolean): void;
  /** Ladefehler; `''` blendet den Hinweis aus */
  showError(text: string): void;
  /** Kurze Blende aus Schwarz beim Umschalten; bei „reduzierte Bewegung“ keine */
  fade(): void;
  /** Ortszeit der Homebase; je Frame aufrufbar */
  showTime(jd: number): void;
  /** Liste mit Höhe, Richtung, Auf- und Untergang nachführen; je Frame aufrufbar */
  showBodies(jd: number, positions: readonly SkyPosition[]): void;
  /** Zeile des Körpers markieren; `null` hebt die Markierung auf */
  mark(id: string | null): void;
}

export function createSkyPanel(
  timeRoot: HTMLElement,
  bodyPanel: HTMLElement,
  app: HTMLElement,
  isOn: () => boolean,
  onToggle: () => void,
  homebase: HomebaseStore,
  /** Ort gespeichert oder gelöscht */
  onSite: () => void,
  /** Tipp auf eine Zeile der Liste */
  onPick: (id: string) => void,
  /** Sichtbare Himmelsansicht, für „Süden“ und „Heimatort“ */
  view: () => Pick<SkyView, 'setSite' | 'resetLook'> | null,
  /** nach „Süden“ oder „Heimatort“ */
  onReturn: () => void,
): SkyPanel {
  const toggle = el('button', { type: 'button', textContent: 'Himmel', title: 'Himmel von der Erde (Taste V)' });
  toggle.setAttribute('aria-pressed', 'false');
  const row = el('div', { className: 'tc-row' });
  row.append(toggle);
  const error = el('div', { className: 'tc-warning', hidden: true });
  timeRoot.append(row, error);

  const panel = el('div', { id: 'sky-panel' });
  const back = el('button', { type: 'button', textContent: 'Zurück ins Weltall', title: 'Himmel ausschalten (Taste V oder Esc)' });
  const title = el('strong');
  const site = el('div');
  const time = el('div', { id: 'sky-time' });
  const showSite = () => {
    title.textContent = `Himmel über ${homebase.current.name}`;
    site.textContent = formatSite(homebase.current);
  };
  showSite();
  const form = createHomebaseForm(homebase, () => {
    showSite();
    onSite();
  });
  const boxes = new Map<keyof SkySwitches, HTMLInputElement>();
  const switches = createSkySwitches((values) => boxes.forEach((box, key) => (box.checked = values[key])));
  const switchList = el('div', { id: 'sky-switches' });
  for (const [key, text] of SKY_SWITCHES) {
    const box = el('input', { type: 'checkbox', checked: true });
    box.addEventListener('change', () => {
      box.blur(); // wie bei den Knöpfen: die Leertaste gehört der Uhr
      switches.set(key, box.checked);
    });
    boxes.set(key, box);
    const label = el('label', { className: 'sky-switch' });
    label.append(box, text);
    switchList.append(label);
  }
  const list = createSkyList(onPick);
  const returns = el('div', { id: 'sky-return', className: 'tc-row' });
  for (const [home, text, hint] of [
    [false, 'Süden', 'Blick wie beim Einschalten'],
    [true, 'Heimatort', 'Blick und Ort zurücksetzen'],
  ] as const) {
    const button = el('button', { type: 'button', textContent: text, title: hint });
    button.addEventListener('click', () => {
      button.blur(); // die Leertaste gehört der Uhr
      list.mark(null); // der Blick zeigt nicht mehr auf den Körper
      backToStart(home, form, view(), homebase.current);
      onReturn();
    });
    returns.append(button);
  }
  panel.append(title, site, time, returns, list.element, switchList, form.button, form.element, back);
  bodyPanel.append(panel);

  // Verlauf am unteren Rand (CSS, nur `body.sky`): folgt Scrollen, Fensterhöhe und Inhalt
  const showMore = () =>
    bodyPanel.classList.toggle('more-below', hasMoreBelow(bodyPanel.scrollTop, bodyPanel.scrollHeight, bodyPanel.clientHeight));
  bodyPanel.addEventListener('scroll', showMore, { passive: true });
  const resized = new ResizeObserver(showMore);
  resized.observe(bodyPanel);
  resized.observe(panel);

  const fader = el('div', { id: 'sky-fade' });
  app.after(fader);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  for (const button of [toggle, back]) {
    button.addEventListener('click', () => {
      button.blur(); // sonst löst die Leertaste den Knopf erneut aus, statt die Uhr anzuhalten
      onToggle();
    });
  }
  window.addEventListener(
    'keydown',
    (e) => {
      const t = e.target;
      const inField = t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && t.type !== 'checkbox');
      const action = skyKey(e, isOn(), inField, form.isOpen());
      if (action === 'pass') return;
      e.stopPropagation();
      if (action === 'block') return;
      e.preventDefault();
      if (action === 'closeForm') form.close();
      else onToggle();
    },
    { capture: true },
  );

  let shown = '';
  return {
    setOn(on) {
      toggle.classList.toggle('active', on);
      toggle.setAttribute('aria-pressed', String(on));
      if (!on) form.close();
    },
    switches: switches.values,
    reset() {
      switches.reset();
      list.mark(null);
    },
    mark: list.mark,
    showBodies(jd, positions) {
      list.update(jd, homebase.current, positions);
    },
    setEnabled(enabled) {
      toggle.disabled = !enabled;
    },
    showError(text) {
      error.textContent = text;
      error.hidden = text === '';
    },
    fade() {
      if (!reducedMotion.matches) fader.animate([{ opacity: 1 }, { opacity: 0 }], 300);
    },
    showTime(jd) {
      // je Frame aufgerufen, die Anzeige wechselt nur je (auf Sekunden gerundeter) Minute
      const key = `${Math.floor(Math.round((jd - 0.5) * 86_400) / 60)}|${homebase.current.tz}`;
      if (key === shown) return;
      shown = key;
      const text = formatLocalTime(jd, homebase.current.tz);
      time.textContent = text;
    },
  };
}
