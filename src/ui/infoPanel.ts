import type { BodyData } from '../data/bodies';
import type { Vec3 } from '../sim/kepler';
import { AU_KM } from '../scale';
import { el } from './dom';

export interface InfoRow {
  /** Stabiler Schlüssel (`sun` = Entfernung zur Sonne, für die Handy-Leiste) */
  key: string;
  label: string;
  value: string;
}

/** Daten des Fokus-Asteroiden, die nicht in `BodyData` stehen (Nummer, Name, absolute Helligkeit H) */
export interface AsteroidInfo {
  num: number;
  name: string;
  H: number;
}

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

const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Entfernung in AU; unter 0,01 AU in km */
export function formatDistance(au: number): string {
  return au < 0.01 ? `${formatSig(au * AU_KM)} km` : `${formatSig(au)} AU`;
}

/** Tage, ab 2 Jahren (730,5 d) Jahre */
export function formatPeriod(days: number): string {
  return days >= 730.5 ? `${formatSig(days / 365.25, 4)} a` : `${formatSig(days, 4)} d`;
}

/** Stunden bis 100 h, darüber Tage */
export function formatDuration(days: number): string {
  return days * 24 < 100 ? `${formatSig(days * 24, 4)} h` : `${formatSig(days, 4)} d`;
}

const TYPE_LABEL: Record<BodyData['type'], string> = { star: 'Stern', planet: 'Planet', dwarf: 'Zwergplanet', moon: 'Mond' };

/** Anzeigename; der Fokus-Asteroid trägt Nummer und (falls vorhanden) Namen */
export function infoTitle(body: BodyData, asteroid?: AsteroidInfo): string {
  return asteroid ? (asteroid.name ? `${asteroid.num} ${asteroid.name}` : String(asteroid.num)) : body.name;
}

/**
 * Zeilen des Info-Panels für den Fokus (ADR 0004, M7.7), nur aus vorhandenen Daten.
 * `positions`: heliozentrisch (AU, ekliptikal) aller Körper inkl. Fokus-Asteroid; `bodies` zum Auflösen des Elternkörpers.
 * Sonne: nur Typ und Radius.
 */
export function infoRows(
  body: BodyData,
  positions: ReadonlyMap<string, Vec3>,
  bodies: readonly BodyData[],
  asteroid?: AsteroidInfo,
): InfoRow[] {
  const rows: InfoRow[] = [];
  const add = (key: string, label: string, value: string) => rows.push({ key, label, value });
  const parent = body.parent ? bodies.find((b) => b.id === body.parent) : undefined;

  add('type', 'Typ', asteroid ? 'Asteroid' : body.type === 'moon' && parent ? `Mond von ${parent.name}` : TYPE_LABEL[body.type]);
  add(
    'radius',
    'Radius',
    asteroid ? `≈ ${formatSig(body.radiusKm)} km (geschätzt, H ${formatSig(asteroid.H)})` : `${formatSig(body.radiusKm, 4)} km`,
  );
  if (body.type === 'star') return rows;

  // Monde: heliozentrisch über den Elternkörper
  const pos = positions.get(parent ? parent.id : body.id);
  if (pos) add('sun', 'Entfernung Sonne', formatDistance(Math.hypot(pos[0], pos[1], pos[2])));
  const earth = positions.get('earth');
  const self = positions.get(body.id);
  if (earth && self && body.id !== 'earth') add('earth', 'Entfernung Erde', formatDistance(dist(self, earth)));

  const o = body.orbit;
  if (o && o.L[1] !== 0) {
    add('period', 'Umlaufzeit', formatPeriod((360 / Math.abs(o.L[1])) * 36525));
  }
  const rate = body.rotation.rate;
  if (body.synchronous) add('day', 'Sterntag', 'gebunden');
  else if (rate !== 0) add('day', 'Sterntag', `${formatDuration(360 / Math.abs(rate))}${rate < 0 ? ', rückläufig' : ''}`);

  if (o) {
    add('a', 'Halbachse a', parent ? `${formatSig(o.a[0] * AU_KM)} km` : `${formatSig(o.a[0])} AU`);
    add('e', 'Exzentrizität e', formatSig(o.e[0]));
    add('i', 'Inklination i', `${Math.abs(o.I[0]).toFixed(2).replace('.', ',')}°`);
  }
  return rows;
}

export interface InfoPanel {
  /** Fokus-Körper (`null` = Übersicht, Panel verborgen) */
  update(body: BodyData | null, positions: ReadonlyMap<string, Vec3>, bodies: readonly BodyData[], asteroid?: AsteroidInfo): void;
}

/**
 * Info-Panel: Desktop oben rechts (alle Zeilen), Handy ≤ 600 px einzeilige Leiste unten (Name · Entfernung zur Sonne),
 * ein Tipp klappt die übrigen Zeilen auf; Esc und Fokuswechsel klappen zu (CSS wertet `open` nur am Handy aus).
 * Das DOM wird nur bei geänderter Ausgabe neu geschrieben.
 */
export function createInfoPanel(root: HTMLElement): InfoPanel {
  const head = el('button', { type: 'button' });
  head.className = 'info-head';
  head.setAttribute('aria-expanded', 'false');
  head.tabIndex = -1; // am Desktop ohne Funktion; am Handy per Tipp bedienbar
  const nameEl = el('span');
  nameEl.className = 'info-name';
  const sumEl = el('span');
  sumEl.className = 'info-sum';
  head.append(nameEl, sumEl);
  const list = el('dl');
  list.className = 'info-rows';
  root.append(head, list);

  const setOpen = (open: boolean) => {
    root.classList.toggle('open', open);
    head.setAttribute('aria-expanded', String(open));
  };
  head.addEventListener('click', () => setOpen(!root.classList.contains('open')));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setOpen(false);
  });

  let lastKey = '';
  let lastId: string | null = null;
  return {
    update(body, positions, bodies, asteroid) {
      root.hidden = !body;
      const id = body ? (asteroid ? `asteroid:${asteroid.num}` : body.id) : null;
      if (id !== lastId) {
        lastId = id;
        setOpen(false);
      }
      if (!body) {
        lastKey = '';
        return;
      }
      const title = infoTitle(body, asteroid);
      const rows = infoRows(body, positions, bodies, asteroid);
      const key = title + '|' + rows.map((r) => `${r.label}=${r.value}`).join('|');
      if (key === lastKey) return;
      lastKey = key;
      nameEl.textContent = title;
      const sum = rows.find((r) => r.key === 'sun') ?? rows[0];
      sumEl.textContent = sum ? sum.value : '';
      list.replaceChildren(
        ...rows.flatMap((r) => {
          const dt = el('dt', { textContent: r.label });
          const dd = el('dd', { textContent: r.value });
          return [dt, dd];
        }),
      );
    },
  };
}
