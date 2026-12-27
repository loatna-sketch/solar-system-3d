import { describe, expect, it } from 'vitest';
import { createScaleTransition } from '../scaleTransition';
import { createClock } from '../sim/clock';
import type { HiddenGroups } from '../visibility';
import { goHome, initialState, type HomeView } from './home';
import { SPEEDS, shareSearch, shareTFromJd, type ShareContext } from './shareState';

const solar: ShareContext = { ids: new Set(['sun', 'earth']), sandboxIds: new Set(['sun', 'earth']), solar: true, defaultSpeed: 'week' };
const exo: ShareContext = { ids: new Set(['trappist-1', 'trappist-1-b']), sandboxIds: new Set(), solar: false, defaultSpeed: 'hour' };
const NOW = 2461034.5;

/** Ansicht in einem beliebigen Zustand: jeder Parameter weicht vom Initialzustand ab */
function dirtyView() {
  const clock = createClock(2451545, 365.2425);
  clock.direction = -1;
  clock.paused = true;
  const scale = createScaleTransition(2);
  scale.progress = scale.target = 1;
  const ui = {
    scaleLabelReal: true,
    sandbox: true,
    sky: true,
    hidden: new Set(['belt', 'labels']) as HiddenGroups,
    focus: 'earth' as string | null,
    expanded: true,
    jumps: 0,
    syncs: 0,
    calls: [] as string[],
  };
  const view: HomeView = {
    clock,
    scale,
    setSpeed: (d) => (clock.rate = d),
    showScale: (real) => (ui.scaleLabelReal = real),
    setSandbox: (on) => {
      ui.calls.push(`setSandbox@${clock.jd}`);
      ui.sandbox = on;
    },
    setSky: (on) => {
      ui.calls.push('setSky');
      ui.sky = on;
      if (!on) clock.rate = 7; // wie createSkyMode: voriges Tempo
    },
    setHidden: (h) => (ui.hidden = h),
    onTimeJump: () => {
      ui.calls.push('onTimeJump');
      ui.jumps++;
    },
    select: (id) => {
      ui.calls.push('select');
      ui.focus = id;
    },
    resetUi: () => {
      ui.calls.push('resetUi');
      ui.expanded = false;
    },
    syncUrl: () => {
      ui.calls.push('syncUrl');
      ui.syncs++;
    },
  };
  return { view, ui };
}

describe('initialState', () => {
  it('Standardwerte des Teilen-Links, Zeit = „jetzt“', () => {
    expect(initialState(solar, NOW)).toEqual({ focus: null, t: null, speed: 'week', direction: 1, paused: false, real: false, sandbox: false, hide: new Set(), sky: false, jd: NOW });
    expect(initialState(exo, NOW).speed).toBe('hour');
  });
});

describe('goHome', () => {
  it.each([
    ['Sonnensystem', solar, 7],
    ['Exosystem', exo, 1 / 24],
  ])('%s: aus beliebigem Zustand zum Initialzustand', (_name, ctx, rate) => {
    const { view, ui } = dirtyView();
    goHome(view, initialState(ctx, NOW));
    expect(view.clock).toEqual(createClock(NOW, rate));
    expect(view.scale.target).toBe(0);
    expect(ui.calls).toEqual(['setSky', `setSandbox@${NOW}`, 'onTimeJump', 'select', 'resetUi', 'syncUrl']);
    expect(ui).toMatchObject({ scaleLabelReal: false, sandbox: false, hidden: new Set(), sky: false, focus: null, expanded: false, jumps: 1, syncs: 1 });
  });

  it('der Link danach trägt nur noch die Uhrzeit', () => {
    const { view, ui } = dirtyView();
    goHome(view, initialState(solar, NOW));
    const search = shareSearch(
      {
        focus: ui.focus,
        t: shareTFromJd(view.clock.jd),
        speed: SPEEDS.find((s) => s.daysPerSecond === view.clock.rate)!.key,
        direction: view.clock.direction,
        paused: view.clock.paused,
        real: view.scale.target === 1,
        sandbox: ui.sandbox,
        hide: ui.hidden,
        sky: ui.sky,
      },
      '?quality=low&focus=earth&speed=year&dir=-1&paused=1&scale=real&sandbox=1&hide=belt&view=sky',
      solar.defaultSpeed,
    );
    expect(search).toBe(`?quality=low&t=${shareTFromJd(NOW)}`);
  });
});
