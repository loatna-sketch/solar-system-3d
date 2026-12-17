import { describe, expect, it } from 'vitest';
import { exoSystems } from '../data/exoplanets';
import { systemFromSearch, systemHref } from './systemSwitch';

describe('systemFromSearch', () => {
  it('fehlt oder unbekannt → Sonnensystem (null)', () => {
    expect(systemFromSearch('', exoSystems)).toBeNull();
    expect(systemFromSearch('?quality=1', exoSystems)).toBeNull();
    expect(systemFromSearch('?system=gibtsnicht', exoSystems)).toBeNull();
    expect(systemFromSearch('?system=', exoSystems)).toBeNull();
  });
  it('bekannte id → System', () => {
    expect(systemFromSearch('?quality=1&system=trappist-1', exoSystems)?.name).toBe('TRAPPIST-1');
  });
});

describe('systemHref', () => {
  it('setzt system und behält quality', () => {
    expect(systemHref('/solar/', '?quality=2', 'trappist-1')).toBe('/solar/?quality=2&system=trappist-1');
    expect(systemHref('/solar/', '', 'trappist-1')).toBe('/solar/?system=trappist-1');
  });
  it('Sonnensystem entfernt nur system', () => {
    expect(systemHref('/solar/', '?system=trappist-1&quality=2', null)).toBe('/solar/?quality=2');
    expect(systemHref('/solar/', '?system=trappist-1', null)).toBe('/solar/');
  });
});
