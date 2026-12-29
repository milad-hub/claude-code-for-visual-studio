import { type HostMessage, post } from '../host.ts';
import { closeDialog, dialogName, note, redrawDialog, showDialog } from '../ui/dialog.ts';
import { byId, type Child, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { popup } from '../ui/popup.ts';
import { bringTextBack, leave, putTextAway } from './session.ts';
import { state } from './state.ts';

const chip = byId('tree');
const bar = byId('tree-bar');
const isName = /^[a-z0-9](?:[\w-]|\.(?!\.|lock$)){0,49}$/i;
const plural = (count: number, what: string): string => `${count.toLocaleString()} ${what}${count === 1 ? '' : 's'}`;
let hiddenBar = '';
let making = '';
let problem = '';

function ask(): void {
  const input = h('input', { class: 'dialog-input', label: 'Name' });
  input.placeholder = 'Name, for example tax-fix';
  input.maxLength = 50;
  input.spellcheck = false;
  input.dataset.first = '';
  const facts = h('dl', { class: 'dialog-facts' });
  const name = (): string => input.value.trim().replace(/\s+/g, '-');
  const good = (): boolean => isName.test(name()) && !name().endsWith('.');
  const go = h('button', { class: 'dialog-button primary', click: () => make() }, 'Start chat');
  const cancel = h('button', { class: 'dialog-button', click: () => closeDialog() }, 'Cancel');
  const draw = (): void => {
    const shown = good() ? name() : '…';
    facts.replaceChildren(h('dt', {}, 'Folder'), h('dd', {}, `.claude\\worktrees\\${shown}`), h('dt', {}, 'Branch'), h('dd', {}, `worktree-${shown}`));
    go.disabled = !good() || !!making;
    cancel.disabled = !!making;
  };
  const make = (): void => {
    if (!good() || making) return;
    making = name();
    problem = '';
    input.disabled = true;
    draw();
    redrawDialog('worktree');
    putTextAway('');
    post({ kind: 'newWorktree', name: making });
  };
  input.addEventListener('input', draw);
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    make();
  });
  const status = (): Child => {
    if (making) return note('Making the copy. This can take a moment…', 'quiet');
    return problem ? note(problem, 'bad') : note('Changes you have not committed are not in the copy.', 'quiet');
  };
  making = problem = '';
  draw();
  showDialog({
    name: 'worktree',
    title: 'New chat in a worktree',
    draw: () => {
      input.disabled = !!making;
      draw();
      return [
        note('Claude works in its own copy of the repository, on its own branch. Your open files stay as they are.', 'quiet'),
        h('div', { class: 'dialog-form-end' }, input),
        facts,
        status(),
        h('div', { class: 'dialog-buttons dialog-form-end' }, go, cancel),
      ];
    },
  });
}

export const newWorktree = (): void => leave(ask);

export function onWorktreeFailed(text: string): void {
  making = '';
  problem = text;
  void bringTextBack();
  redrawDialog('worktree');
}

const goBack = (): void => leave(() => {
  putTextAway('');
  post({ kind: 'leaveWorktree' });
});

export function onWorktreeWork({ files, commits, branch }: Extract<HostMessage, { kind: 'worktreeWork' }>): void {
  if (!state.tree || dialogName()) return;
  const keep = h('button', { class: 'dialog-button primary', click: () => closeDialog() }, 'Keep it');
  keep.dataset.first = '';
  const remove = (): void => {
    closeDialog();
    putTextAway('');
    post({ kind: 'removeWorktree', files });
  };
  const lost = plural(files, 'file');
  const go = h('button', { class: `dialog-button${files ? ' danger' : ''}`, click: remove }, files ? `Remove and lose ${lost}` : 'Remove');
  const left = h('dd', { class: files ? 'warn' : 'good' }, files ? lost : 'Nothing');
  const facts = h('dl', { class: 'dialog-facts' }, h('dt', {}, 'Not committed'), left);
  if (commits) facts.append(h('dt', {}, 'Not merged or pushed'), h('dd', { class: 'good' }, `${plural(commits, 'commit')}, kept on the branch ${branch}`));
  const text = files ? note('Files that are not committed exist only here and would be lost.', 'warn') : note('Nothing would be lost.');
  showDialog({
    name: 'worktree',
    title: `Remove the worktree ${state.tree}?`,
    draw: () => [text, facts, note('The sessions stay in the list.', 'quiet'), h('div', { class: 'dialog-buttons dialog-form-end' }, go, keep)],
  });
}

function openMenu(): void {
  const { left, bottom } = chip.getBoundingClientRect();
  popup(left, bottom + 4, `Worktree ${state.tree}`, [
    [
      { label: 'Open its solution', run: () => post({ kind: 'openWorktreeSolution' }) },
      { label: 'Back to the main folder', run: goBack },
    ],
    [{ label: 'Remove…', run: () => leave(() => post({ kind: 'worktreeWork' })) }],
  ]);
}

export function drawWorktree(shown: boolean): void {
  const { tree } = state;
  chip.hidden = !tree || shown;
  bar.hidden = chip.hidden || hiddenBar === tree;
  if (chip.hidden) return;
  chip.replaceChildren(icon('branch', 13), h('span', {}, tree));
  chip.dataset.tip = `This chat works in the worktree ${tree}`;
  chip.setAttribute('aria-label', chip.dataset.tip);
  chip.onclick = openMenu;
  const hide = (): void => {
    hiddenBar = tree;
    bar.hidden = true;
  };
  bar.replaceChildren(
    h('span', {}, 'This chat works in its own copy. Visual Studio still shows the main folder.'),
    h('button', { class: 'dialog-link', click: () => post({ kind: 'openWorktreeSolution' }) }, 'Open its solution'),
    h('button', { class: 'ghost', label: 'Hide', click: hide }, icon('close', 13)),
  );
}
