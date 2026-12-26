import { h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';

const maxShown = 2000;
const badLine = /^\s*(?:fatal|error)\b.*:/i;
const backgroundLine = /^.*Command (?:running in background|was .*backgrounded.*?) with ID: ([\w-]+)\b.*$/m;
const marks = '↳\n'.repeat(60);

interface CommandView {
  command: string;
  power: boolean;
  folder: string;
  output?: string;
  failed: boolean;
  moved: boolean;
  open?: () => void;
  running: boolean;
}

export const exitCode = (output: string): string | undefined => /^Exit code (\d+)(?=\n|$)/.exec(output)?.[1];
export const backgroundId = (output: string): string | undefined => backgroundLine.exec(output)?.[1];

export function fold<T>(items: T[], head: number, tail: number, draw: (item: T, index: number) => Node): Node[] {
  const hidden = items.length - head - tail;
  const drawn = (from: number, to: number): Node[] => items.slice(from, to).map((item, i) => draw(item, from + i));
  if (hidden < 2) return drawn(0, items.length);
  const more = h(
    'button',
    {
      class: 'fold-lines',
      click: () =>
        more.replaceWith(
          ...drawn(head, Math.min(head + maxShown, items.length - tail)),
          ...(hidden > maxShown ? [h('div', { class: 'fold-rest' }, `${hidden - maxShown} more lines are not shown`)] : []),
        ),
    },
    h('span', {}, `${hidden} more lines`),
    icon('down', 11),
  );
  return [...drawn(0, head), more, ...drawn(items.length - tail, items.length)];
}

function commandLines(view: CommandView): HTMLElement {
  const lines = view.command.replace(/\s+$/, '').split('\n');
  const folder = /^\s*(?:cd|Set-Location)\s/.test(view.command) ? '' : view.folder;
  const prompt = view.power ? `${folder}> ` : `${folder ? `${folder} ` : ''}$ `;
  return h('div', { class: 'command-lines' }, ...fold(lines, 2, 1, (line, i) => {
    const el = h('div', { class: i ? 'command-line' : 'command-line first' }, i === 0 && h('span', { class: 'prompt' }, prompt), line || ' ');
    el.dataset.marks = marks;
    return el;
  }));
}

function outputLines(text: string, failed: boolean): Node[] {
  return fold(text.replace(/\s+$/, '').split('\n'), 3, 5, (line) =>
    h('div', { class: failed && badLine.test(line) ? 'output-line bad' : 'output-line' }, line || ' '),
  );
}

export function commandBox(view: CommandView): HTMLElement[] {
  const box = [commandLines(view)];
  if (view.output === undefined) return box;
  const id = backgroundId(view.output);
  let text = view.output.replace(/^Exit code \d+\n?/, '');
  if (id) text = text.replace(backgroundLine, '').trim();
  const label = view.moved ? 'Moved to the background' : 'Started in the background';
  const notice =
    id && h('div', { class: 'output-line' }, view.open && !view.running ? h('button', { class: 'output-link', click: view.open }, label) : label, ` · ${id}`);
  const link = id && view.open && view.running && h('button', { class: 'output-link show', click: view.open }, 'Show output');
  if (!id && !text.trim()) text = '(no output)';
  box.push(h('div', { class: 'output-lines' }, link, notice, ...(text.trim() ? outputLines(text, view.failed) : [])));
  return box;
}
