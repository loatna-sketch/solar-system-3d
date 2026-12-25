import { describe, expect, it } from 'vitest';
import { afterDetails, afterSelect, closeAll, initialPanels, isPhoneWidth, onWidthChange, togglePanel } from './panels';

describe('panelState', () => {
  it('Breakpoint: ≤ 600 px Handy, darüber Desktop', () => {
    expect(isPhoneWidth(390)).toBe(true);
    expect(isPhoneWidth(600)).toBe(true);
    expect(isPhoneWidth(601)).toBe(false);
  });
  it('Start: Handy beide zu, Desktop beide offen', () => {
    expect(initialPanels(true)).toEqual({ list: false, time: false });
    expect(initialPanels(false)).toEqual({ list: true, time: true });
  });
  it('Toggle schaltet nur das gewählte Panel', () => {
    const s = togglePanel(initialPanels(true), 'list');
    expect(s).toEqual({ list: true, time: false });
    expect(togglePanel(s, 'list')).toEqual({ list: false, time: false });
    expect(togglePanel(s, 'time')).toEqual({ list: true, time: true });
  });
  it('Auswahl schließt die Liste, das Zeitpanel bleibt', () => {
    expect(afterSelect({ list: true, time: true })).toEqual({ list: false, time: true });
  });
  it('Info aufklappen schließt das Zeitpanel', () => {
    expect(afterDetails({ list: false, time: true })).toEqual({ list: false, time: false });
  });

  it('Esc schließt beide', () => {
    expect(closeAll()).toEqual({ list: false, time: false });
  });
  it('Breitenwechsel setzt den Startzustand der neuen Breite', () => {
    expect(onWidthChange(true)).toEqual({ list: false, time: false });
    expect(onWidthChange(false)).toEqual({ list: true, time: true });
  });
});
