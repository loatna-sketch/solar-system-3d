import { focusedSystemId } from '../scene/moonSystem';
import { el, isFormControl } from './dom';
import { moveHighlight, searchKey, searchSelectable, type BeltIndex, type SearchHit } from './bodySearch';
import type { HiddenGroups } from '../visibility';
import { COMET_GROUP_ID, isEntryHidden, keyCommand, SATELLITE_GROUP_ID, SPACECRAFT_GROUP_ID, stepMoon, visibleEntries, type TreeBody } from './bodyTree';

/**
 * Hierarchische Körperliste mit Tastenkürzeln: 0/Esc = Übersicht, S = Sonne, 1–9 = n-ter Planet,
 * `,` / `.` = vorheriger/nächster Mond des fokussierten Systems. onSelect(null) steht für die Übersicht.
 */
export function createBodyList(
  root: HTMLElement,
  planetsAndMoons: TreeBody[],
  onSelect: (id: string | null) => void,
  /** wird vor dem Fokussieren der Suche (`/`) aufgerufen, z. B. um ein eingeklapptes Panel zu öffnen */
  beforeSearchFocus: () => void = () => {},
  /** nur wählbare Körper/Treffer anbieten (Sandbox: ohne Monde, Asteroiden, Sonden); Änderung mit refresh() übernehmen */
  isSelectable: (id: string) => boolean = () => true,
  /** Ausgeblendete Gruppen und trotzdem gezeigte IDs: nicht sichtbare Einträge sind abgedunkelt (ADR 0010); Änderung mit redraw() */
  visibility: () => { hidden: HiddenGroups; reveal: ReadonlySet<string> } = () => ({ hidden: new Set(), reveal: new Set() }),
): { redraw(): void; setActive(id: string | null): void; setBelt(belt: BeltIndex): void; setSpacecraft(crafts: { id: string; name: string }[]): void; setSatellites(sats: { id: string; name: string; kind: 'telescope' | 'station' }[]): void; refresh(): void; reset(): void } {
  /** Körper plus (nach dem Laden) Raumsonden und Satelliten; alle Funktionen unten arbeiten auf `bodies` */
  let bodies: TreeBody[] = planetsAndMoons;
  let craftBodies: TreeBody[] = [];
  let satBodies: TreeBody[] = [];
  const planets = bodies.filter((b) => b.type === 'planet');
  const sun = bodies.find((b) => b.type === 'star')!;
  let activeId: string | null = null;
  let dwarfsOpen = false;
  let craftsOpen = false;
  let cometsOpen = false;
  let satsOpen = false;
  let hits: SearchHit[] = [];
  let belt: BeltIndex | null = null;
  let highlight = 0;
  const input = el('input', {
    type: 'search',
    id: 'body-search',
    placeholder: 'Suchen … /',
    autocomplete: 'off',
    spellcheck: false,
  });
  input.setAttribute('aria-label', 'Körper suchen');
  root.before(input);

  const hintFor = (id: string, type: TreeBody['type']): string => {
    if (type === 'star') return ' (Taste S)';
    if (type === 'planet') return ` (Taste ${planets.findIndex((p) => p.id === id) + 1})`;
    return type === 'moon' ? ' (Tasten , und .)' : '';
  };

  const listed = () => bodies.filter((b) => isSelectable(b.id));
  const search = () => searchSelectable(input.value, bodies, belt, isSelectable);

  const currentSystem = () => {
    const active = activeId ? bodies.find((b) => b.id === activeId) : undefined;
    return active?.type === 'satellite' ? 'earth' : focusedSystemId(active); // Satelliten gehören zum Erdsystem (ADR 0011)
  };

  const dim = (button: HTMLButtonElement, id: string) => {
    const { hidden, reveal } = visibility();
    if (!isEntryHidden(id, bodies, hidden, reveal)) return;
    button.classList.add('dimmed');
    button.title = `${button.title || button.textContent} · ausgeblendet`;
  };

  const choose = (id: string) => {
    input.value = '';
    input.blur();
    hits = [];
    onSelect(id);
  };

  const renderHits = () => {
    if (hits.length === 0) {
      const restricted = listed().length < bodies.length;
      const none = el('div', { textContent: restricted ? 'Keine Treffer – in der Sandbox nur Sonne, Planeten, Zwergplaneten' : 'Keine Treffer' });
      none.classList.add('no-hits');
      root.replaceChildren(none);
      return;
    }
    root.replaceChildren(
      ...hits.map((h, i) => {
        const b = el('button', { type: 'button', textContent: h.label, tabIndex: -1 });
        b.classList.toggle('hit-highlight', i === highlight);
        b.setAttribute('aria-selected', String(i === highlight));
        b.addEventListener('mousedown', (ev) => ev.preventDefault());
        b.addEventListener('click', () => choose(h.id));
        dim(b, h.id);
        return b;
      }),
    );
  };

  const render = () => {
    if (input.value.trim()) return renderHits();
    const system = currentSystem();
    const buttons: HTMLButtonElement[] = [];
    const overview = el('button', { type: 'button', textContent: 'Übersicht', title: 'Übersicht (Taste 0)' });
    overview.classList.toggle('active', activeId === null);
    overview.addEventListener('click', () => onSelect(null));
    buttons.push(overview);

    for (const e of visibleEntries(listed(), system, dwarfsOpen, craftsOpen, activeId, cometsOpen, satsOpen)) {
      if (e.kind === 'group') {
        const g = el('button', { type: 'button', textContent: `${e.expanded ? '▾' : '▸'} ${e.name}` });
        g.classList.add('group');
        g.title = `${e.name} ein-/ausklappen`;
        g.setAttribute('aria-expanded', String(e.expanded));
        g.addEventListener('click', () => {
          if (e.id === SPACECRAFT_GROUP_ID) craftsOpen = !e.expanded;
          else if (e.id === SATELLITE_GROUP_ID) satsOpen = !e.expanded;
          else if (e.id === COMET_GROUP_ID) cometsOpen = !e.expanded;
          else dwarfsOpen = !e.expanded;
          render();
        });
        dim(g, e.id);
        buttons.push(g);
      } else {
        const b = el('button', { type: 'button', textContent: e.name, title: e.name + hintFor(e.id, e.type) });
        b.classList.toggle('child', e.depth === 1);
        b.classList.toggle('active', e.id === activeId);
        b.addEventListener('click', () => onSelect(e.id));
        dim(b, e.id);
        buttons.push(b);
      }
    }
    const hadFocus = root.contains(document.activeElement) ? document.activeElement?.textContent : null;
    root.replaceChildren(...buttons);
    if (hadFocus) buttons.find((b) => b.textContent === hadFocus)?.focus();
  };

  input.addEventListener('input', () => {
    hits = search();
    highlight = 0;
    render();
  });
  input.addEventListener('keydown', (e) => {
    const act = searchKey(e.key, hits.length);
    if (!act) return;
    e.preventDefault();
    if (act.type === 'move') {
      highlight = moveHighlight(highlight, act.dir, hits.length);
      render();
    } else if (act.type === 'choose') {
      choose(hits[highlight].id);
    } else {
      input.value = '';
      hits = [];
      input.blur();
      render();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) {
      e.preventDefault();
      beforeSearchFocus();
      input.focus();
      return;
    }
    const cmd = keyCommand(e, isFormControl(e.target));
    if (!cmd) return;
    if (cmd.type === 'overview') onSelect(null);
    else if (cmd.type === 'sun') onSelect(sun.id);
    else if (cmd.type === 'planet') {
      if (planets[cmd.index]) onSelect(planets[cmd.index].id);
    } else {
      const next = stepMoon(listed(), currentSystem(), activeId, cmd.dir);
      if (next) onSelect(next);
    }
  });

  /** Sonden bzw. Satelliten sind geladen: Gruppe und Suchtreffer nachreichen */
  const rebuildBodies = () => {
    bodies = [...planetsAndMoons, ...craftBodies, ...satBodies];
    if (input.value.trim()) hits = search();
    render();
  };

  render();
  return {
    redraw: render,
    setActive(id) {
      activeId = id;
      render();
    },
    setSpacecraft(crafts) {
      craftBodies = crafts.map((c) => ({ id: c.id, name: c.name, type: 'spacecraft' }));
      rebuildBodies();
    },
    setSatellites(sats) {
      satBodies = sats.map((s) => ({ id: s.id, name: s.name, type: 'satellite', kind: s.kind }));
      rebuildBodies();
    },
    /** Wählbarkeit hat sich geändert (Sandbox an/aus): Treffer und Liste neu aufbauen */
    refresh() {
      if (input.value.trim()) hits = search();
      highlight = 0;
      render();
    },
    /** „Home“: Suche leer, alle Gruppen zugeklappt */
    reset() {
      input.value = '';
      input.blur();
      hits = [];
      highlight = 0;
      dwarfsOpen = craftsOpen = cometsOpen = satsOpen = false;
      render();
    },
    /** Gürtel ist geladen: Asteroiden-Treffer nachreichen, falls schon gesucht wird */
    setBelt(b) {
      belt = b;
      if (!input.value.trim()) return;
      hits = search();
      highlight = 0;
      render();
    },
  };
}
