import type { Clock } from '../sim/clock';
import { dateToJd } from '../sim/time';
import { el, isFormControl } from './dom';
import { formatUtc, parseDateInput, toDateInputValue } from './format';
import { SPEEDS, nearestSpeed } from './shareState';

const COPY_LABEL = 'Link kopieren';

/** Gültigkeitsbereich der JPL-Elemente (Tabelle 1) */
const VALID_FROM = dateToJd(new Date('1800-01-01T00:00:00Z'));
const VALID_TO = dateToJd(new Date('2051-01-01T00:00:00Z'));

/**
 * Zeitsteuerung als HTML-Overlay. Schreibt direkt in die Clock;
 * onJump wird nach Datumssprüngen aufgerufen (z. B. um Bahnlinien neu zu berechnen).
 */
export function createTimeControls(root: HTMLElement, clock: Clock, onJump: () => void, getShareUrl: () => string): { update(): void; setSpeed(daysPerSecond: number): void; setSandbox(active: boolean): void; setMaxSpeed(daysPerSecond: number | null): void } {
  const date = el('div', { className: 'tc-date' });
  const warning = el('div', { className: 'tc-warning', textContent: 'Außerhalb 1800–2050: Genauigkeit reduziert' });

  const play = el('button', { type: 'button', title: 'Start/Pause (Leertaste)' });
  const dir = el('button', { type: 'button', title: 'Zeitrichtung umkehren' });
  const speed = el('select', { title: 'Geschwindigkeit' });
  // Nächstliegendes Preset wählen und die Uhr darauf setzen, damit Anzeige und Uhr nie auseinanderlaufen
  const initial = SPEEDS.indexOf(nearestSpeed(clock.rate));
  clock.rate = SPEEDS[initial].daysPerSecond;
  SPEEDS.forEach(({ label }, i) => speed.add(new Option(label, String(i), false, i === initial)));
  const dateInput = el('input', { type: 'date', title: 'Zu Datum springen (UTC)', min: '0001-01-01', max: '9999-12-31' });
  const today = el('button', { type: 'button', textContent: 'Heute' });

  const copy = el('button', { type: 'button', className: 'tc-copy', textContent: COPY_LABEL, title: 'Link zur aktuellen Ansicht kopieren' });

  const row = el('div', { className: 'tc-row' });
  row.append(play, dir, speed);
  const row2 = el('div', { className: 'tc-row' });
  row2.append(dateInput, today);
  root.append(date, row, row2, copy, warning);

  const jumpTo = (jd: number) => {
    clock.jd = jd;
    onJump();
  };

  play.addEventListener('click', () => (clock.paused = !clock.paused));
  dir.addEventListener('click', () => (clock.direction = clock.direction === 1 ? -1 : 1));
  speed.addEventListener('change', () => (clock.rate = SPEEDS[Number(speed.value)].daysPerSecond));
  dateInput.addEventListener('change', () => {
    const jd = parseDateInput(dateInput.value);
    if (jd !== null) jumpTo(jd);
  });
  today.addEventListener('click', () => jumpTo(dateToJd(new Date())));
  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  copy.addEventListener('click', () => {
    const url = getShareUrl();
    const done = () => {
      copy.textContent = 'Kopiert ✓';
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => (copy.textContent = COPY_LABEL), 1500);
    };
    // Ohne Clipboard-API (unsicherer Kontext) oder bei Ablehnung: Link zum Selbstkopieren anzeigen
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(done, () => window.prompt(COPY_LABEL, url));
    else window.prompt(COPY_LABEL, url);
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !isFormControl(e.target)) {
      e.preventDefault();
      if (e.repeat) return;
      clock.paused = !clock.paused;
    }
  });

  let lastText = '';
  let sandbox = false;
  let maxSpeed = Infinity;
  return {
    /** Sandbox: Die Gültigkeitswarnung 1800–2050 gilt für die Kepler-Elemente, nicht für die Sim */
    setSandbox(active) {
      sandbox = active;
    },
    /** Geschwindigkeit auf ein Preset setzen (nächstliegendes) und die Auswahl nachführen, z. B. „1 Stunde/s“ für Begegnungen */
    setSpeed(daysPerSecond) {
      const i = SPEEDS.indexOf(nearestSpeed(Math.min(daysPerSecond, maxSpeed)));
      clock.rate = SPEEDS[i].daysPerSecond;
      speed.value = String(i);
    },
    /** Himmel (ADR 0013): schnellere Stufen sperren; `null` = alle wählbar */
    setMaxSpeed(daysPerSecond) {
      maxSpeed = daysPerSecond ?? Infinity;
      SPEEDS.forEach((s, i) => (speed.options[i].disabled = s.daysPerSecond > maxSpeed));
    },
    update() {
      const text = formatUtc(clock.jd);
      if (text !== lastText) {
        date.textContent = lastText = text;
      }
      play.textContent = clock.paused ? '▶' : '⏸';
      dir.textContent = clock.direction === 1 ? '⏩' : '⏪';
      warning.hidden = sandbox || (clock.jd >= VALID_FROM && clock.jd < VALID_TO);
      // Datumsfeld folgt der Uhr (außer während der Eingabe), damit jede Auswahl ein change-Event auslöst
      if (document.activeElement !== dateInput) {
        const value = toDateInputValue(clock.jd);
        if (dateInput.value !== value) dateInput.value = value;
      }
    },
  };
}
