import { describe, expect, it } from 'vitest';
// @ts-expect-error reines JS-Skript ohne Typen
import { fitLibration, fitMeanElements, patchMoons, patchOrbit } from '../../scripts/fetch-elements.mjs';

const JD_J2000 = 2451545.0;

describe('fitMeanElements', () => {
  // Synthetische oskulierende Elemente mit bekannten Raten; L läuft mehrfach um 360° (Entrollen)
  const rows = Array.from({ length: 5480 }, (_, i) => {
    const jd = 2415020.5 + 10 * i;
    const d = jd - JD_J2000;
    const n = 0.1; // Grad/Tag
    const node = (80 + 0.01 * (d / 36525) * 100) % 360;
    const w = 70;
    const M = (30 + n * d) % 360;
    return { jd, e: 0.1, I: 10 + 0.5 * (d / 36525), node: (node + 360) % 360, w, M: (M + 360) % 360, n, a: 3 };
  });
  const fit = fitMeanElements(rows);

  it('trifft Raten und Werte bei J2000', () => {
    expect(fit.a).toEqual([3, 0]);
    expect(fit.e[0]).toBeCloseTo(0.1, 9);
    expect(fit.I[0]).toBeCloseTo(10, 6);
    expect(fit.I[1]).toBeCloseTo(0.5, 6);
    expect(fit.longNode[1]).toBeCloseTo(0.01 * 100, 5);
    expect(fit.L[1]).toBeCloseTo(0.1 * 36525 + 1, 4); // n + Ω̇
    expect(fit.L[0]).toBeCloseTo((80 + 70 + 30) % 360, 4);
  });

  it('normiert Winkel-Achsenabschnitte nach [0, 360)', () => {
    for (const k of ['L', 'longPeri', 'longNode']) {
      expect(fit[k][0]).toBeGreaterThanOrEqual(0);
      expect(fit[k][0]).toBeLessThan(360);
    }
  });
});

describe('patchOrbit', () => {
  const text = [
    '[',
    '  {',
    '    "id": "a", "name": "A",',
    '    "orbit": {',
    '      "a": [1, 0]',
    '    }',
    '  },',
    '  {',
    '    "id": "b", "name": "B",',
    '    "orbit": {',
    '      "a": [2, 0]',
    '    }',
    '  }',
    ']',
  ].join('\n');
  const orbit = { a: [9, 0], e: [0, 0], I: [0, 0], L: [0, 0], longPeri: [0, 0], longNode: [0, 0] };

  it('ersetzt nur den Block des gewählten Körpers', () => {
    const out: string = patchOrbit(text, 'b', orbit);
    expect(out).toContain('"a": [1, 0]');
    expect(out).toContain('"a": [9, 0]');
    expect(out).not.toContain('"a": [2, 0]');
    expect(out.split('\n').filter((l) => l.includes('"orbit"'))).toHaveLength(2);
  });

  it('wirft bei unbekannter ID', () => {
    expect(() => patchOrbit(text, 'x', orbit)).toThrow();
  });
});

describe('fitLibration', () => {
  it('findet Amplitude, Periode und Phase einer Sinusschwingung', () => {
    const T = Array.from({ length: 1500 }, (_, i) => -0.85 + (i * 1.5) / 1500);
    const y = T.map((t) => 30 * Math.sin((2 * Math.PI * t * 100) / 70 + 1));
    const { amp, periodYears, phase } = fitLibration(T, y);
    expect(amp).toBeCloseTo(30, 0);
    expect(periodYears).toBeGreaterThan(69.5);
    expect(periodYears).toBeLessThan(70.5);
    expect(phase).toBeCloseTo((1 * 180) / Math.PI, -1);
  });
});

describe('patchMoons', () => {
  const base = '[\n  {\n    "id": "sun", "type": "star"\n  }';
  const moon = (id: string) => `  {\n    "id": "${id}", "type": "moon", "parent": "sun",\n    "orbit": {}\n  }`;
  it('hängt Monde an und ersetzt sie beim zweiten Lauf (idempotent)', () => {
    const once = patchMoons(base + '\n]\n', [moon('a'), moon('b')]);
    expect(JSON.parse(once).map((b: { id: string }) => b.id)).toEqual(['sun', 'a', 'b']);
    const twice = patchMoons(once, [moon('c')]);
    expect(JSON.parse(twice).map((b: { id: string }) => b.id)).toEqual(['sun', 'c']);
    expect(patchMoons(twice, [moon('c')])).toBe(twice);
  });
});
