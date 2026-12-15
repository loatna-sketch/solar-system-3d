import { describe, expect, it } from 'vitest';
import { bodies } from '../data/bodies';
import { createClock } from '../sim/clock';
import { heliocentricPosition } from '../sim/kepler';
import { heliocentricPositions } from '../sim/system';
import { dateToJd } from '../sim/time';
import { COMPRESSED, toScene } from '../scale';
import { SANDBOX_IDS, createSandbox, isSandboxKey, isSelectableIn, massLabel } from './sandbox';
import { asteroidId } from '../sim/belt';

const JD0 = dateToJd(new Date('2000-01-01T12:00:00Z'));
const key = (k: string, o: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; repeat: boolean }> = {}) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...o });

describe('Sandbox-Zustand', () => {
  it('startet inaktiv, Eintritt aktiviert, Verlassen deaktiviert', () => {
    const s = createSandbox();
    expect(s.active).toBe(false);
    expect(s.state).toBeNull();
    s.enter(JD0);
    expect(s.active).toBe(true);
    expect(s.startJd).toBe(JD0);
    s.exit();
    expect(s.active).toBe(false);
    expect(s.state).toBeNull();
  });

  it('Eintritt ohne Sprung: Szenenposition = Kepler-Position des Körpers (< 1e-9)', () => {
    const jd = dateToJd(new Date('2024-06-15T00:00:00Z'));
    const s = createSandbox();
    s.enter(jd);
    for (const b of bodies.filter((x) => SANDBOX_IDS.has(x.id) && x.orbit)) {
      const a = toScene(s.position(b.id), COMPRESSED);
      const k = toScene(heliocentricPosition(b.orbit!, jd), COMPRESSED);
      expect(Math.hypot(a[0] - k[0], a[1] - k[1], a[2] - k[2]), b.id).toBeLessThan(1e-9);
    }
  });

  it('Erde der Sandbox ist das Erde-Mond-Baryzentrum: ≤ 5e-5 AU (≈ 7500 km) neben der Anzeige im Kepler-Modus', () => {
    const jd = dateToJd(new Date('2024-06-15T00:00:00Z'));
    const s = createSandbox();
    s.enter(jd);
    const e = s.position('earth');
    const k = heliocentricPositions(bodies, jd).get('earth')!;
    expect(Math.hypot(e[0] - k[0], e[1] - k[1], e[2] - k[2])).toBeLessThan(5e-5);
  });

  it('SANDBOX_IDS: Sonne, 8 Planeten, 5 Zwergplaneten, keine Monde', () => {
    expect(SANDBOX_IDS.size).toBe(14);
    expect(SANDBOX_IDS.has('moon')).toBe(false);
    expect(SANDBOX_IDS.has('earth')).toBe(true);
  });

  it('step: Uhr folgt der Sim, vorwärts und rückwärts reversibel', () => {
    const s = createSandbox();
    s.enter(JD0);
    const p0 = s.position('mars');
    const clock = createClock(JD0 + 30);
    expect(s.step(clock)).toBe(false);
    expect(clock.jd).toBeCloseTo(JD0 + 30, 9);
    expect(s.position('mars')).not.toEqual(p0);
    clock.jd = JD0;
    s.step(clock);
    const p1 = s.position('mars');
    for (let k = 0; k < 3; k++) expect(Math.abs(p1[k] - p0[k])).toBeLessThan(1e-9);
  });

  it('step: Schrittdeckel – Sim hinkt nach, Uhr bleibt auf dem Sim-Stand (nichts wird übersprungen)', () => {
    const s = createSandbox();
    s.enter(JD0);
    const clock = createClock(JD0 + 1000);
    expect(s.step(clock)).toBe(true);
    expect(clock.jd).toBeCloseTo(JD0 + 40, 9); // 400 × 0,1 d
    expect(s.state!.jd).toBe(clock.jd);
  });

  it('step ohne Sandbox ändert die Uhr nicht', () => {
    const s = createSandbox();
    const clock = createClock(JD0);
    expect(s.step(clock)).toBe(false);
    expect(clock.jd).toBe(JD0);
  });

  it('Datumssprung startet neu ab dem neuen Datum, Zurücksetzen ab dem Eintritts- bzw. Neustartdatum', () => {
    const s = createSandbox();
    s.enter(JD0);
    const clock = createClock(JD0 + 30);
    s.step(clock);
    const jump = JD0 + 5000;
    s.restart(jump);
    expect(s.startJd).toBe(jump);
    expect(s.state!.jd).toBe(jump);
    clock.jd = jump + 10;
    s.step(clock);
    expect(s.reset()).toBe(jump);
    expect(s.state!.jd).toBe(jump);
    // Zustand identisch zu einem frischen Eintritt
    const fresh = createSandbox();
    fresh.enter(jump);
    expect(s.position('jupiter')).toEqual(fresh.position('jupiter'));
  });

  it('restart/reset ohne Sandbox bleiben wirkungslos', () => {
    const s = createSandbox();
    s.restart(JD0);
    expect(s.active).toBe(false);
    s.reset();
    expect(s.active).toBe(false);
  });
});

describe('Taste N', () => {
  it('schaltet bei n/N, ignoriert Formularfelder, Modifikatoren und Wiederholung', () => {
    expect(isSandboxKey(key('n'), false)).toBe(true);
    expect(isSandboxKey(key('N'), false)).toBe(true);
    expect(isSandboxKey(key('n'), true)).toBe(false);
    expect(isSandboxKey(key('n', { ctrlKey: true }), false)).toBe(false);
    expect(isSandboxKey(key('n', { metaKey: true }), false)).toBe(false);
    expect(isSandboxKey(key('n', { altKey: true }), false)).toBe(false);
    expect(isSandboxKey(key('n', { repeat: true }), false)).toBe(false);
    expect(isSandboxKey(key('m'), false)).toBe(false);
  });
});

describe('Masse (M8.7)', () => {
  it('stepMass: Stufen, Grenzen, Geschwindigkeit bleibt, Zurücksetzen und Datumssprung stellen ×1 wieder her', () => {
    const s = createSandbox();
    s.enter(JD0);
    const v0 = s.speedKmS('jupiter');
    expect(s.massFactor('jupiter')).toBe(1);
    expect(s.stepMass('jupiter', 1)).toBe(10);
    expect(s.massFactor('jupiter')).toBe(10);
    expect(s.speedKmS('jupiter')).toBe(v0);
    for (let i = 0; i < 10; i++) s.stepMass('jupiter', 1);
    expect(s.massFactor('jupiter')).toBe(1000);
    for (let i = 0; i < 10; i++) s.stepMass('jupiter', -1);
    expect(s.massFactor('jupiter')).toBe(0);
    s.stepMass('jupiter', 1);
    s.reset();
    expect(s.massFactor('jupiter')).toBe(1);
    s.stepMass('saturn', 1);
    s.restart(JD0 + 10);
    expect(s.massFactor('saturn')).toBe(1);
  });

  it('Jupiter-Geschwindigkeit ≈ 13 km/s; ohne Sandbox wirft stepMass', () => {
    const s = createSandbox();
    expect(() => s.stepMass('jupiter', 1)).toThrow();
    s.enter(JD0);
    expect(s.speedKmS('jupiter')).toBeGreaterThan(12.5);
    expect(s.speedKmS('jupiter')).toBeLessThan(13.8);
  });

  it('massLabel: „Jupiter ×10“, „Erde ×0,1“', () => {
    expect(massLabel('Jupiter', 10)).toBe('Jupiter ×10');
    expect(massLabel('Erde', 0.1)).toBe('Erde ×0,1');
    expect(massLabel('Sonne', 0)).toBe('Sonne ×0');
  });
});

describe('Besucherstern (M8.8)', () => {
  it('addVisitor: hasVisitor, Startort (−200, 15, 0) AU, zweiter Klick ersetzt', () => {
    const s = createSandbox();
    s.enter(JD0);
    expect(s.hasVisitor).toBe(false);
    s.addVisitor();
    expect(s.hasVisitor).toBe(true);
    const p = s.position('visitor');
    expect(p[0]).toBeCloseTo(-200, 9);
    expect(p[1]).toBeCloseTo(15, 9);
    expect(s.speedKmS('visitor')).toBeCloseTo(20, 9);
    s.step(createClock(JD0 + 30));
    expect(s.position('visitor')[0]).toBeGreaterThan(-200 + 0.3);
    const n = s.state!.ids.length;
    s.addVisitor();
    expect(s.state!.ids.length).toBe(n);
    expect(s.position('visitor')[0]).toBeCloseTo(-200, 9);
  });

  it('Zurücksetzen und Datumssprung entfernen ihn; Masse-×1 bleibt für die übrigen', () => {
    const s = createSandbox();
    s.enter(JD0);
    s.addVisitor();
    s.stepMass('jupiter', 1);
    s.reset();
    expect(s.hasVisitor).toBe(false);
    expect(s.massFactor('jupiter')).toBe(1);
    s.step(createClock(JD0 + 30)); // Puffer schrumpft: alles bleibt endlich
    expect(Array.from(s.state!.r).every(Number.isFinite)).toBe(true);
    s.addVisitor();
    s.restart(JD0 + 10);
    expect(s.hasVisitor).toBe(false);
  });

  it('ohne Sandbox: addVisitor wirft, hasVisitor false; Verlassen entfernt ihn', () => {
    const s = createSandbox();
    expect(s.hasVisitor).toBe(false);
    expect(() => s.addVisitor()).toThrow();
    s.enter(JD0);
    s.addVisitor();
    s.exit();
    expect(s.hasVisitor).toBe(false);
  });

  it('der Besucher gehört nicht zu SANDBOX_IDS (nicht wählbar)', () => {
    expect(SANDBOX_IDS.has('visitor')).toBe(false);
  });
});

describe('Wählbarkeit in der Sandbox (Liste, Suche, Fokus)', () => {
  it('außerhalb ist alles wählbar, in der Sandbox nur Sonne, Planeten, Zwergplaneten', () => {
    for (const id of ['io', 'moon', asteroidId(4), 'voyager1', 'sun', 'mars']) expect(isSelectableIn(false, id)).toBe(true);
    for (const id of ['sun', 'earth', 'mars', 'pluto']) expect(isSelectableIn(true, id)).toBe(true);
    for (const id of ['io', 'moon', asteroidId(4), 'voyager1']) expect(isSelectableIn(true, id)).toBe(false);
  });
});
