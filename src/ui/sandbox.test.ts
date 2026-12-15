import { describe, expect, it } from 'vitest';
import { bodies } from '../data/bodies';
import { createClock } from '../sim/clock';
import { heliocentricPosition } from '../sim/kepler';
import { heliocentricPositions } from '../sim/system';
import { dateToJd } from '../sim/time';
import { COMPRESSED, toScene } from '../scale';
import { SANDBOX_IDS, createSandbox, isSandboxKey } from './sandbox';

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
