import { describe, expect, it, vi } from 'vitest';
import { createClock } from '../sim/clock';
import { SKY_ENTER_RATE, SKY_MAX_RATE, createSkySwitches, SKY_SWITCHES, createSkyMode, skyKey, skyRate, hasMoreBelow, backToStart } from './skyPanel';
import { EXAMPLE_HOMEBASE } from './homebase';
import { SPEEDS } from './shareState';

const speed = (key: string) => SPEEDS.find((s) => s.key === key)!.daysPerSecond;
const key = (k: string, extra: Partial<Parameters<typeof skyKey>[0]> = {}) => ({
  key: k,
  code: k === ' ' ? 'Space' : '',
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  repeat: false,
  ...extra,
});

describe('skyKey', () => {
  it('im Himmel: nur Leertaste und Pos1 erreichen die anderen Kürzel, V und Esc schalten aus', () => {
    for (const k of ['m', 'h', 'H', 'n', 's', '1', '8', '/', '[']) expect(skyKey(key(k), true, false), k).toBe('block');
    expect(skyKey(key(' '), true, false)).toBe('pass');
    expect(skyKey(key('Home'), true, false)).toBe('pass');
    expect(skyKey(key('v'), true, false)).toBe('toggle');
    expect(skyKey(key('Escape'), true, false)).toBe('toggle');
    expect(skyKey(key('v', { repeat: true }), true, false)).toBe('block');
  });

  it('im Weltraum: nur V greift', () => {
    expect(skyKey(key('V'), false, false)).toBe('toggle');
    for (const k of ['m', 'Escape', ' ', 'Home']) expect(skyKey(key(k), false, false), k).toBe('pass');
  });

  it('offenes Formular: Esc schließt zuerst das Formular, V den Himmel', () => {
    expect(skyKey(key('Escape'), true, true, true)).toBe('closeForm');
    expect(skyKey(key('v'), true, false, true)).toBe('toggle');
    expect(skyKey(key('Escape'), false, false, true)).toBe('pass');
  });

  it('gehaltenes Esc wirkt nur einmal', () => {
    for (const on of [true, false]) expect(skyKey(key('Escape', { repeat: true }), on, false)).toBe('block');
  });

  it('Eingabefelder und Strg/Meta/Alt bleiben unberührt; Esc schaltet auch dort aus', () => {
    expect(skyKey(key('v'), false, true)).toBe('pass');
    expect(skyKey(key('m'), true, true)).toBe('pass');
    expect(skyKey(key('v', { ctrlKey: true }), false, false)).toBe('pass');
    expect(skyKey(key('r', { metaKey: true }), true, false)).toBe('pass');
    expect(skyKey(key('Escape'), true, true)).toBe('toggle');
  });
});

describe('Schalter im Himmels-Panel', () => {
  it('beim Start alle an, je Schalter unabhängig, „Home“ schaltet wieder ein', () => {
    const changed = vi.fn();
    const switches = createSkySwitches(changed);
    expect(SKY_SWITCHES.map(([, text]) => text)).toEqual(['Sternbilder', 'Ekliptik', 'Deep-Sky', 'Polarstern', 'Atmosphäre']);
    const keys = SKY_SWITCHES.map(([key]) => key);
    for (const key of keys) expect(switches.values[key], key).toBe(true);
    for (const key of keys) {
      switches.set(key, false);
      expect(keys.filter((k) => !switches.values[k])).toEqual([key]);
      switches.reset();
      expect(keys.every((k) => switches.values[k])).toBe(true);
    }
    expect(changed).toHaveBeenCalledTimes(2 * keys.length);
    switches.set('ecliptic', false);
    expect(createSkySwitches().values.ecliptic).toBe(true); // nichts gespeichert
  });
});

describe('Tempo', () => {
  it('User: Echtzeit, Link: höchstens „1 Stunde/s“, langsamer bleibt', () => {
    expect(SKY_ENTER_RATE).toBe(speed('realtime'));
    expect(SKY_MAX_RATE).toBe(speed('hour'));
    expect(skyRate(speed('week'), true)).toBe(speed('realtime'));
    expect(skyRate(speed('realtime'), true)).toBe(speed('realtime'));
    expect(skyRate(speed('year'), false)).toBe(speed('hour'));
    expect(skyRate(speed('minute'), false)).toBe(speed('minute'));
  });
});

function setup(available = true) {
  const clock = createClock(2461400, speed('week'));
  let max: number | null = null;
  const view = { show: vi.fn(), hide: vi.fn() };
  const failed = vi.fn();
  const load = vi.fn(() => Promise.resolve(view));
  const mode = createSkyMode({
    clock,
    now: () => 2461500,
    setSpeed: (d) => (clock.rate = d),
    setMaxSpeed: (d) => (max = d),
    available: () => available,
    load,
    switched: () => {},
    wanted: () => {},
    failed,
  });
  return { clock, view, mode, load, failed, max: () => max };
}
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('createSkyMode', () => {
  it('Einschalten bremst, Ausschalten stellt das vorige Tempo wieder her', async () => {
    const { clock, view, mode, load, max } = setup();
    mode.set(true);
    await settle();
    expect(mode.view).toBe(view);
    expect([clock.rate, max()]).toEqual([speed('realtime'), SKY_MAX_RATE]);
    mode.set(false);
    expect([clock.rate, max(), mode.view]).toEqual([speed('week'), null, null]);
    expect(view.hide).toHaveBeenCalledTimes(1);
    mode.set(true);
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('Einschalten durch den User springt auf jetzt; pausierte Uhr und Link behalten ihre Zeit', async () => {
    for (const [paused, byUser, jd] of [[false, true, 2461500], [true, true, 2461400], [false, false, 2461400]] as const) {
      const { clock, mode } = setup();
      clock.paused = paused;
      mode.set(true, byUser);
      await settle();
      expect(clock.jd, `paused ${paused}, byUser ${byUser}`).toBe(jd);
    }
  });

  it('nicht verfügbar (Sandbox, Exosystem): bleibt aus', () => {
    const { mode, load } = setup(false);
    mode.set(true);
    expect(mode.on).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });

  it('vor dem Laden wieder ausgeschaltet: Ansicht und Tempo bleiben', async () => {
    const { clock, view, mode } = setup();
    mode.set(true);
    mode.set(false);
    await settle();
    expect(view.show).not.toHaveBeenCalled();
    expect(clock.rate).toBe(speed('week'));
  });

  it('Link: schon während des Ladens höchstens „1 Stunde/s“', () => {
    const { clock, mode } = setup();
    clock.rate = speed('year');
    mode.set(true, false);
    expect(clock.rate).toBe(speed('hour'));
  });

  it('Ladefehler: aus, Hinweis, nächster Versuch lädt neu', async () => {
    const { mode, load, failed } = setup();
    load.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    mode.set(true);
    await settle();
    expect(mode.on).toBe(false);
    expect(failed).toHaveBeenCalledTimes(1);
    mode.set(true);
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    expect(mode.view).not.toBeNull();
  });
});

describe('hasMoreBelow', () => {
  it.each([
    // scrollTop, scrollHeight, clientHeight
    [0, 500, 500, false], // alles sichtbar
    [0, 0, 0, false], // ausgeblendet
    [0, 502, 500, false], // innerhalb der Toleranz
    [0, 503, 500, true],
    [0, 900, 500, true], // oben
    [200, 900, 500, true], // Mitte
    [397.5, 900, 500, true],
    [398, 900, 500, false], // Toleranzgrenze
    [399.5, 900, 500, false], // gebrochenes Ende (Zoom)
    [400, 900, 500, false], // Ende
    [410, 900, 500, false], // iOS-Gummiband
  ])('scrollTop %d, %d/%d → %s', (top, scroll, client, expected) => {
    expect(hasMoreBelow(top, scroll, client)).toBe(expected);
  });
});

describe('backToStart', () => {
  const setup = () => {
    const calls: string[] = [];
    const form = { close: () => void calls.push('close') };
    const view = { setSite: (s: unknown) => void calls.push(s === EXAMPLE_HOMEBASE ? 'site' : '?'), resetLook: () => void calls.push('look') };
    return { calls, form, view };
  };

  it('„Süden“ stellt nur den Blick zurück', () => {
    const { calls, form, view } = setup();
    backToStart(false, form, view, EXAMPLE_HOMEBASE);
    expect(calls).toEqual(['look']);
  });

  it('„Heimatort“: Formular zu, erst der Ort, dann der Blick', () => {
    const { calls, form, view } = setup();
    backToStart(true, form, view, EXAMPLE_HOMEBASE);
    expect(calls).toEqual(['close', 'site', 'look']);
  });

  it('ohne Ansicht (Weltraum, Laden) kein Fehler', () => {
    const { calls, form } = setup();
    backToStart(false, form, null, EXAMPLE_HOMEBASE);
    backToStart(true, form, null, EXAMPLE_HOMEBASE);
    expect(calls).toEqual(['close']);
  });
});
