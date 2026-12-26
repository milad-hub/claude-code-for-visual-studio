import { type Turn } from '../chat/prompt.ts';
import { post, type TurnChange } from '../host.ts';
import { h } from '../ui/dom.ts';
import { type Item } from '../ui/menu.ts';
import { showNotice } from './notice.ts';
import { state } from './state.ts';
import { changes, panel, transcript } from './view.ts';

export function drawChanges(added = 0, removed = 0): void {
  changes.hidden = !transcript.edited;
  changes.replaceChildren(added || removed ? counts(added, removed) : '±');
}

const counts = (added: number, removed: number): HTMLElement =>
  h(
    'span',
    {},
    added > 0 && h('span', { class: 'added' }, `+${short(added)}`),
    added > 0 && removed > 0 && ' ',
    removed > 0 && h('span', { class: 'removed' }, `−${short(removed)}`),
  );
const short = (count: number): string => (count < 1000 ? String(count) : `${(count / 1000).toFixed(count < 10_000 ? 1 : 0).replace(/\.0$/, '')}k`);
const inFolder = (path: string): string =>
  state.folder && path.toLowerCase().startsWith(`${state.folder.toLowerCase()}\\`) ? path.slice(state.folder.length + 1) : path;

export function onChanges(items: { path: string; added: number; removed: number }[]): void {
  const id = state.sessionId;
  const show = (path: string): void => post({ kind: 'openChange', id, path });
  if (!items.length) return showNotice('No file changes to review in this session.');
  if (items.length === 1) return show(items[0]!.path);
  panel.open(
    {
      kind: 'changes',
      label: 'Changes',
      groups: [
        {
          items: items.map((c): Item => ({
            label: inFolder(c.path).split('\\').pop()!,
            detail: inFolder(c.path),
            right: counts(c.added, c.removed),
            run: () => show(c.path),
          })),
        },
      ],
      tab: `${items.length} changed files`,
      filter: 'Search files…',
      empty: 'No matching files',
    },
    changes,
  );
}

let reviewed: (Turn & { line: HTMLElement; shown?: boolean }) | null = null;

export function reviewTurn(turn: Turn, line: HTMLElement): void {
  if (panel.kind === 'changes') return panel.close();
  reviewed = { ...turn, line };
  askTurnChanges();
}

function askTurnChanges(): void {
  post({ kind: 'turnChanges', id: state.sessionId, prompt: reviewed!.prompt, next: reviewed!.next });
}

export function onTurnChanges(prompt: string, items: TurnChange[]): void {
  const turn = reviewed;
  if (turn?.prompt !== prompt) return;
  const { next } = turn;
  const id = state.sessionId;
  if (!items.length && !turn.shown) return showNotice('Nothing is left of these changes.');
  const undo = (change: TurnChange): HTMLElement => {
    const button = h('button', { class: 'undo-change', click: (event: Event) => {
      event.stopPropagation();
      if (state.busy) return showNotice('Stop the reply before you undo a change.');
      if (change.created && !button.classList.contains('sure')) {
        button.classList.add('sure');
        button.textContent = 'Move to Recycle Bin?';
        return;
      }
      button.disabled = true;
      post({ kind: 'undoChange', id, prompt, next, path: change.path });
    } }, 'Undo');
    return button;
  };
  const groups = [
    {
      items: items.map((c): Item => ({
        label: inFolder(c.path).split('\\').pop()!,
        detail: inFolder(c.path),
        right: h(
          'span',
          { class: 'change-right' },
          c.note ? h('span', { class: 'change-note' }, c.note) : null,
          counts(c.added, c.removed),
          c.note ? null : undo(c),
        ),
        keepOpen: true,
        tip: c.note === 'too large' ? 'This file is too large to compare' : 'Compare',
        run: c.note === 'too large' ? undefined : () => post({ kind: 'openTurnChange', id, prompt, next, path: c.path }),
      })),
    },
  ];
  if (turn.shown) return panel.update(groups);
  panel.open(
    {
      kind: 'changes',
      label: 'Changes of this reply',
      groups,
      top: turn.others ? h('div', { class: 'change-hint' }, 'Changes by commands and subagents are not included.') : undefined,
      tab: `${items.length} changed file${items.length === 1 ? '' : 's'}`,
      filter: 'Search files…',
      empty: 'No matching files',
      closed: () => void (turn.shown = false),
    },
    turn.line,
  );
  turn.shown = true;
}

export function onUndone(prompt: string, problem?: string | null): void {
  if (problem) showNotice(problem);
  if (reviewed?.shown && reviewed.prompt === prompt) askTurnChanges();
}
