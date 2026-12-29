import { post } from '../host.ts';
import { h } from '../ui/dom.ts';
import { type Item } from '../ui/menu.ts';
import { showNotice } from './notice.ts';
import { state } from './state.ts';
import { changes, panel, transcript } from './view.ts';

export function drawChanges(added = 0, removed = 0): void {
  changes.hidden = !transcript.edited;
  changes.replaceChildren(added || removed ? counts(added, removed) : '±');
}

export const counts = (added: number, removed: number): HTMLElement =>
  h(
    'span',
    {},
    added > 0 && h('span', { class: 'added' }, `+${short(added)}`),
    added > 0 && removed > 0 && ' ',
    removed > 0 && h('span', { class: 'removed' }, `−${short(removed)}`),
  );
const short = (count: number): string => (count < 1000 ? String(count) : `${(count / 1000).toFixed(count < 10_000 ? 1 : 0).replace(/\.0$/, '')}k`);
export const nameOf = (path: string): string => path.split('\\').pop()!;
export const inFolder = (path: string): string =>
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
            label: nameOf(c.path),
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
