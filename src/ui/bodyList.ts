import { focusedSystemId } from '../scene/moonSystem';
import { el, isFormControl } from './dom';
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

  const hintFor = (id: string, type: TreeBody['type']): string => {
    if (type === 'star') return ' (Taste S)';
    if (type === 'planet') return ` (Taste ${planets.findIndex((p) => p.id === id) + 1})`;
    return type === 'moon' ? ' (Tasten , und .)' : '';
  };

  const currentSystem = () => focusedSystemId(activeId ? bodies.find((b) => b.id === activeId) : undefined);

  const render = () => {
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

  window.addEventListener('keydown', (e) => {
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
