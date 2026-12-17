import { describe, expect, it } from 'vitest';
import { exoSystems } from '../data/exoplanets';
import { toBodyData } from '../sim/exoplanet';
import { planetColor, styleExoBodies } from './exoColors';

describe('planetColor (ADR 0006)', () => {
  it('Gestein an den Bandgrenzen', () => {
    expect([174, 175, 319, 320, 999, 1000].map((t) => planetColor('rocky', t))).toEqual(['#cfd8e0', '#7c9a8a', '#7c9a8a', '#b89a78', '#b89a78', '#c8502a']);
  });
  it('neptunartig und Gasriese', () => {
    expect([399, 400].map((t) => planetColor('neptune', t))).toEqual(['#8fc8e0', '#a8b8c8']);
    expect([999, 1000].map((t) => planetColor('giant', t))).toEqual(['#d2b48c', '#c8885a']);
  });
});

describe('styleExoBodies TRAPPIST-1', () => {
  const sys = exoSystems.find((s) => s.id === 'trappist-1')!;
  const styled = styleExoBodies(sys, toBodyData(sys));
  it('Stern #ffa24c getönt', () => {
    expect(styled[0].color).toBe('#ffa24c');
    expect(styled[0].tintTexture).toBe(true);
  });
  it('b, c heiß, d–g gemäßigt, h gefroren', () => {
    expect(styled.slice(1).map((b) => b.color)).toEqual(['#b89a78', '#b89a78', '#7c9a8a', '#7c9a8a', '#7c9a8a', '#7c9a8a', '#cfd8e0']);
  });
});
