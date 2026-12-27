import { parsecToLightYears } from '../sim/exoplanet';
import { dateToJd, jdToDate } from '../sim/time';

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** Astronomische Jahreszählung: …, −0001, 0000, 0001, … */
const formatYear = (y: number) => (y < 0 ? `-${pad(-y, 4)}` : pad(y, 4));

/** „YYYY-MM-DD hh:mm UTC“; funktioniert auch außerhalb 0000–9999 (anders als toISOString) */
export function formatUtc(jd: number): string {
  const d = new Date(Math.round(jdToDate(jd).getTime() / 1000) * 1000); // auf Sekunden runden: 10:00:00 darf nicht als 09:59 erscheinen
  if (Number.isNaN(d.getTime())) return '–';
  return (
    `${formatYear(d.getUTCFullYear())}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` +
    `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`
  );
}

const localFormats = new Map<string, Intl.DateTimeFormat>();

/** Ortszeit, z. B. „Sa., 26.12.2026, 21:51 MEZ“; vor dem Jahr 1 (Intl verschweigt die Ära) als UTC */
export function formatLocalTime(jd: number, timeZone: string): string {
  const d = new Date(Math.round(jdToDate(jd).getTime() / 1000) * 1000); // wie `formatUtc`
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1) return formatUtc(jd);
  let format = localFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('de-AT', {
      timeZone,
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZoneName: 'short',
    });
    localFormats.set(timeZone, format);
  }
  return format.format(d);
}

/** Wert für <input type="date">; '' außerhalb 0001–9999, weil das Feld das nicht darstellen kann */
export function toDateInputValue(jd: number): string {
  const d = jdToDate(jd);
  const y = d.getUTCFullYear();
  if (Number.isNaN(y) || y < 1 || y > 9999) return '';
  return `${pad(y, 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Parst „YYYY-MM-DD“ aus <input type="date"> als UTC-Mitternacht; null bei ungültigem Wert */
export function parseDateInput(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const jd = dateToJd(new Date(`${value}T00:00:00Z`));
  return Number.isFinite(jd) ? jd : null;
}

/** Massefaktor mit deutschem Komma: 0,1 → „0,1“, 10 → „10“ */
export const formatFactor = (k: number): string => String(k).replace('.', ',');

const NBSP = ' ';

/** Auf `digits` signifikante Stellen, deutsches Komma, Tausender per Leerzeichen (ohne Locale-Abhängigkeit) */
export function formatSig(x: number, digits = 3): string {
  if (!Number.isFinite(x)) return '–';
  if (x === 0) return '0';
  x = Number(x.toPrecision(digits)); // zuerst runden: ein Übertrag (0,99996 → 1) ändert die Größenordnung
  const mag = Math.floor(Math.log10(Math.abs(x)));
  const decimals = Math.max(0, digits - 1 - mag);
  const step = 10 ** (mag - digits + 1);
  const rounded = decimals > 0 ? Number(x.toFixed(Math.min(decimals, 20))) : Math.round(x / step) * step;
  const [int, frac] = Math.abs(rounded).toFixed(Math.min(decimals, 20)).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return `${rounded < 0 ? '-' : ''}${grouped}${frac ? `,${frac}` : ''}`;
}

/** Entfernung in Lichtjahren: „40,7 Lj“ */
export function formatLightYears(pc: number): string {
  return `${formatSig(parsecToLightYears(pc))} Lj`;
}
