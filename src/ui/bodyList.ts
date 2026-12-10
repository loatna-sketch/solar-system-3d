import { focusedSystemId } from '../scene/moonSystem';
import { el, isFormControl } from './dom';
import { moveHighlight, searchBodies, type SearchHit } from './bodySearch';
import { keyCommand, stepMoon, visibleEntries, type TreeBody } from './bodyTree';

/**
 * Hierarchische Körperliste mit Tastenkürzeln: 0/Esc = Übersicht, S = Sonne, 1–9 = n-ter Planet,
 * `,` / `.` = vorheriger/nächster Mond des fokussierten Systems. onSelect(null) steht für die Übersicht.
 */
export function createBodyList(
  root: HTMLElement,
  bodies: TreeBody[],
  onSelect: (id: string | null) => void,
): { setActive(id: string | null): void } {
  const planets = bodies.filter((b) => b.type === 'planet');
  const sun = bodies.find((b) => b.type === 'star')!;
  let activeId: string | null = null;
  let dwarfsOpen = false;
  let hits: SearchHit[] = [];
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

  const currentSystem = () => focusedSystemId(activeId ? bodies.find((b) => b.id === activeId) : undefined);

  const choose = (id: string) => {
    input.value = '';
    input.blur();
    hits = [];
    onSelect(id);
  };

  const renderHits = () => {
    if (hits.length === 0) {
      const none = el('div', { textContent: 'Keine Treffer' });
      none.classList.add('no-hits');
      root.replaceChildren(none);
      return;
    }
    root.replaceChildren(
      ...hits.map((h, i) => {
        const b = el('button', { type: 'button', textContent: h.label, tabIndex: -1 });
        b.classList.toggle('active', i === highlight);
        b.addEventListener('mousedown', (ev) => ev.preventDefault());
        b.addEventListener('click', () => choose(h.id));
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

    for (const e of visibleEntries(bodies, system, dwarfsOpen)) {
      if (e.kind === 'group') {
        const g = el('button', { type: 'button', textContent: `${e.expanded ? '▾' : '▸'} ${e.name}` });
        g.classList.add('group');
        g.title = 'Zwergplaneten ein-/ausklappen';
        g.setAttribute('aria-expanded', String(e.expanded));
        g.addEventListener('click', () => {
          dwarfsOpen = !e.expanded;
          render();
        });
        buttons.push(g);
      } else {
        const b = el('button', { type: 'button', textContent: e.name, title: e.name + hintFor(e.id, e.type) });
        b.classList.toggle('child', e.depth === 1);
        b.classList.toggle('active', e.id === activeId);
        b.addEventListener('click', () => onSelect(e.id));
        buttons.push(b);
      }
    }
    const hadFocus = root.contains(document.activeElement) ? document.activeElement?.textContent : null;
    root.replaceChildren(...buttons);
    if (hadFocus) buttons.find((b) => b.textContent === hadFocus)?.focus();
  };

  input.addEventListener('input', () => {
    hits = searchBodies(input.value, bodies);
    highlight = 0;
    render();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      highlight = moveHighlight(highlight, e.key === 'ArrowDown' ? 1 : -1, hits.length);
      render();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (hits[highlight]) choose(hits[highlight].id);
    } else if (e.key === 'Escape') {
      input.value = '';
      hits = [];
      input.blur();
      render();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isFormControl(e.target)) {
      e.preventDefault();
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
      const next = stepMoon(bodies, currentSystem(), activeId, cmd.dir);
      if (next) onSelect(next);
    }
  });

  render();
  return {
    setActive(id) {
      activeId = id;
      render();
    },
  };
}
