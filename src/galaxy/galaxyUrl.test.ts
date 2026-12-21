import { describe, expect, it } from 'vitest';
import { galaxyPageHref, galaxySearch, parseGalaxyState, systemPageHref } from './galaxyUrl';

const ids = ['trappist-1', 'proxima-cen'];

describe('parseGalaxyState', () => {
  it('Defaults bei leerer oder unbekannter URL', () => {
    expect(parseGalaxyState('', ids)).toEqual({ level: 'galaxy', focus: null, real: false });
    expect(parseGalaxyState('?level=foo&scale=x&focus=sun', ids)).toEqual({ level: 'galaxy', focus: null, real: false });
  });
  it('near mit bekanntem Fokus und scale=real', () => {
    expect(parseGalaxyState('?level=near&focus=trappist-1&scale=real', ids)).toEqual({ level: 'near', focus: 'trappist-1', real: true });
    expect(parseGalaxyState('?level=near&focus=sun', ids).focus).toBe('sun');
  });
  it('ungültige Werte werden einzeln ignoriert', () => {
    expect(parseGalaxyState('?level=near&focus=gibtsnicht&scale=real', ids)).toEqual({ level: 'near', focus: null, real: true });
  });
});

describe('galaxySearch', () => {
  it('Defaults entfallen, quality bleibt', () => {
    expect(galaxySearch({ level: 'galaxy', focus: null, real: false }, '')).toBe('');
    expect(galaxySearch({ level: 'galaxy', focus: 'sun', real: false }, '?quality=1')).toBe('?quality=1');
  });
  it('setzt level/focus/scale und ersetzt alte Werte', () => {
    expect(galaxySearch({ level: 'near', focus: 'trappist-1', real: true }, '?quality=2&level=near&focus=sun')).toBe(
      '?quality=2&level=near&focus=trappist-1&scale=real',
    );
  });
  it('Roundtrip', () => {
    const s = { level: 'near', focus: 'proxima-cen', real: true } as const;
    expect(parseGalaxyState(galaxySearch(s, ''), ids)).toEqual(s);
  });
});

describe('Hrefs', () => {
  it('System → Karte: nur quality', () => {
    expect(galaxyPageHref('')).toBe('galaxy.html');
    expect(galaxyPageHref('?system=trappist-1&quality=1&focus=earth')).toBe('galaxy.html?quality=1');
    expect(galaxyPageHref('', 'sun')).toBe('galaxy.html?level=near&focus=sun');
    expect(galaxyPageHref('?system=trappist-1&quality=1', 'trappist-1')).toBe('galaxy.html?quality=1&level=near&focus=trappist-1');
  });
  it('Karte → System: system + quality; Sonne ohne system', () => {
    expect(systemPageHref('?quality=1&level=near', 'trappist-1')).toBe('index.html?quality=1&system=trappist-1');
    expect(systemPageHref('', 'trappist-1')).toBe('index.html?system=trappist-1');
    expect(systemPageHref('?scale=real', null)).toBe('index.html');
    expect(systemPageHref('?quality=2', null)).toBe('index.html?quality=2');
  });
});
