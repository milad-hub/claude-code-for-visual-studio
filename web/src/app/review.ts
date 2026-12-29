import { add, type Attachment, inert, type Message, ranged, token } from '../chat/attachments.ts';
import { diff } from '../chat/diff.ts';
import { type Turn } from '../chat/prompt.ts';
import { type ChangePart, type OtherChange, post, type TurnChange } from '../host.ts';
import { closeDialog, dialogName, redrawDialog, showDialog } from '../ui/dialog.ts';
import { h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { sends } from '../ui/send-key.ts';
import { counts, inFolder, nameOf } from './changes.ts';
import { hand } from './deliver.ts';
import { showNotice } from './notice.ts';
import { leftRewind } from './requests.ts';
import { state } from './state.ts';
import { scroller } from './view.ts';

interface Comment { path: string; part: number; line: number; text: string }
interface Marks { kept: Set<string>; comments: Map<string, Comment> }
interface Review extends Turn, Marks {
  items: TurnChange[];
  rest: OtherChange[];
  opening: boolean;
  drawn: Map<string, HTMLElement>;
  problems: Map<string, string>;
  sure?: string;
  waiting?: string;
}

const marks = new Map<string, Marks>();
const bar = h('div', { class: 'review-bar' });
let review: Review | null = null;

const keyOf = (path: string, part: number): string => `${part}:${path}`;
const isOpen = (): boolean => !!review && dialogName() === 'review';
const widthOf = (): number => Math.min(scroller.clientWidth, 960) - 60;
const redraw = (): void => redrawDialog('review');
const openParts = ({ parts, note }: TurnChange): ChangePart[] => (note === 'undone' ? [] : parts.filter((part) => !part.undone));

export function reviewTurn(turn: Turn): void {
  const kept = marks.get(turn.prompt) ?? { kept: new Set(), comments: new Map() };
  marks.set(turn.prompt, kept);
  review = { ...turn, ...kept, items: [], rest: [], opening: true, drawn: new Map(), problems: new Map() };
  ask();
}

function ask(): void {
  post({ kind: 'turnChanges', id: state.sessionId, prompt: review!.prompt, next: review!.next });
}

export function onTurnChanges(prompt: string, items: TurnChange[], rest: OtherChange[]): void {
  if (review?.prompt !== prompt) return;
  review.items = items;
  review.rest = rest;
  if (isOpen()) return redraw();
  if (!review.opening) return;
  review.opening = false;
  if (!items.length && !rest.length) return showNotice('Nothing is left of these changes.');
  showDialog({ name: 'review', title: 'Review this reply', action: bar, draw: () => drawReview(review!) });
}

export function onUndone(prompt: string, problem?: string | null): void {
  if (review?.prompt !== prompt) return problem ? showNotice(problem) : undefined;
  const path = review.waiting ?? '';
  if (problem) review.problems.set(path, problem);
  if (problem && !isOpen()) showNotice(problem);
  ask();
  review.waiting = undefined;
  redraw();
}

function drawReview(current: Review): HTMLElement[] {
  drawBar(current);
  return [
    h('div', { class: 'review' }, ...current.items.map((change) => drawFile(current, change)), ...drawRest(current)),
    ...(current.others ? [hint('Commands are only watched in Bash and in a Git repository, so some changes can be missing.')] : []),
    ...(current.comments.size ? [foot(current)] : []),
  ];
}

function drawBar(current: Review): void {
  const { items, kept, rest } = current;
  const keys = items.flatMap((change) => change.parts.flatMap((part, i) => (openParts(change).includes(part) ? keyOf(change.path, i) : [])));
  const done = keys.filter((key) => kept.has(key)).length;
  const count = new Set([...items, ...rest].map(({ path }) => path.toLowerCase())).size;
  const files = `${count} file${count === 1 ? '' : 's'}`;
  const all = h('button', { class: 'review-button', click: () => {
    for (const key of keys) kept.add(key);
    redraw();
    document.querySelector<HTMLElement>('.dialog-close')?.focus();
  } }, 'Keep all');
  bar.replaceChildren(
    h('span', { class: 'review-count' }, keys.length ? `${files}, ${done} of ${keys.length} changes kept` : files),
    ...(done < keys.length ? [all] : []),
  );
}

const hint = (text: string): HTMLElement => h('div', { class: 'review-hint' }, text);

const folderOf = (path: string): HTMLElement => h('span', { class: 'review-folder' }, inFolder(path).split('\\').slice(0, -1).join('\\'));

function drawRest(current: Review): HTMLElement[] {
  if (!current.rest.length) return [];
  const why = hint('Only listed, because something else can have changed them too.');
  const title = h('div', { class: 'review-rest' }, h('h3', {}, 'By commands and subagents'), why);
  return [title, ...current.rest.map((change) => drawOther(current, change))];
}

function drawOther(current: Review, change: OtherChange): HTMLElement {
  const { path, subagent, created, deleted, added, removed, parts } = change;
  const kind = [created && 'new', deleted && 'deleted', subagent ? 'by a subagent' : 'by a command'].filter(Boolean).join(', ');
  const open = (): void => post({ kind: 'openFile', path });
  const show = h('button', { class: 'ghost', label: `Open ${nameOf(path)}`, title: 'Open', click: open }, icon('external', 14));
  show.dataset.key = `open ${path}`;
  const known = `rest ${subagent} ${path}`;
  const shown = current.drawn.get(known) ?? h('div', { class: 'review-part' }, diff(parts, path, { width: widthOf() }));
  current.drawn.set(known, shown);
  const more = parts.reduce((sum, part) => sum + part.more, 0);
  return h(
    'section',
    { class: 'review-file', label: nameOf(path) },
    h(
      'div',
      { class: 'review-head' },
      h('h3', {}, nameOf(path)),
      folderOf(path),
      h('span', { class: 'review-note' }, kind),
      counts(added, removed),
      deleted ? null : show,
    ),
    parts.length ? shown : null,
    more ? hint(`${more.toLocaleString()} more lines.`) : null,
  );
}

function drawFile(current: Review, change: TurnChange): HTMLElement {
  const { path, note, parts } = change;
  const problem = current.problems.get(path);
  const { prompt, next } = current;
  const compare = h('button', {
    class: 'ghost',
    label: `Compare ${nameOf(path)} in Visual Studio`,
    title: 'Compare in Visual Studio',
    click: () => post({ kind: 'openTurnChange', id: state.sessionId, prompt, next, path }),
  }, icon('external', 14));
  compare.dataset.key = `compare ${path}`;
  return h(
    'section',
    { class: 'review-file', label: nameOf(path) },
    h(
      'div',
      { class: 'review-head' },
      h('h3', {}, nameOf(path)),
      folderOf(path),
      note ? h('span', { class: 'review-note' }, note === 'undone' ? 'undone' : `${note}, so it cannot be undone here`) : counts(change.added, change.removed),
      note === 'too large' ? null : compare,
      !note && openParts(change).length > 1 ? undoButton(current, change, 'Undo file') : null,
    ),
    problem ? h('div', { class: 'review-problem', role: 'alert' }, problem) : null,
    ...(note === 'undone' ? [] : parts.map((part, i) => drawPart(current, change, part, i))),
  );
}

function undoButton(current: Review, change: TurnChange, label: string, part?: number): HTMLElement {
  const { path, created } = change;
  const key = `undo ${part ?? 'all'} ${path}`;
  const button = h('button', { class: 'review-button undo-change', click: () => {
    if (state.busy) {
      current.problems.set(path, 'Stop the reply before you undo a change.');
      return redraw();
    }
    if (created && current.sure !== key) {
      current.sure = key;
      return redraw();
    }
    current.sure = undefined;
    current.waiting = path;
    current.problems.delete(path);
    post({ kind: 'undoChange', id: state.sessionId, prompt: current.prompt, next: current.next, path, part });
    redraw();
  } }, created && current.sure === key ? 'Move to Recycle Bin?' : label);
  button.classList.toggle('sure', created && current.sure === key);
  button.disabled = current.waiting !== undefined;
  button.dataset.key = key;
  return button;
}

function placeText({ created }: TurnChange, { newStart, lines, more }: ChangePart): string {
  if (created) return 'New file';
  const before = lines.findIndex((line) => line[0] !== ' ');
  const added = lines.filter((line) => line[0] === '+').length;
  const first = newStart + before;
  if (!added) return `Removed after line ${first - 1}`;
  return added + more === 1 ? `Line ${first}` : `Lines ${first} to ${first + added + more - 1}`;
}

function drawPart(current: Review, change: TurnChange, part: ChangePart, index: number): HTMLElement {
  const key = keyOf(change.path, index);
  const kept = !part.undone && current.kept.has(key);
  const keep = h('button', { class: 'review-button', click: () => {
    if (!current.kept.delete(key)) current.kept.add(key);
    redraw();
  } }, ...(kept ? [icon('check', 12), 'Kept'] : ['Keep']));
  keep.ariaPressed = String(kept);
  keep.dataset.key = `keep ${key}`;
  const buttons = [!change.note && !kept ? undoButton(current, change, 'Undo', index) : null, keep];
  const look = ['review-part', kept && 'kept', part.undone && 'undone'].filter(Boolean).join(' ');
  return h(
    'div',
    { class: look },
    h('div', { class: 'review-place' }, h('span', {}, placeText(change, part)), ...(part.undone ? [h('span', { class: 'review-note' }, 'Undone')] : buttons)),
    lines(current, change, part, index),
    part.more ? hint(`${part.more.toLocaleString()} more lines. Compare in Visual Studio to see them.`) : null,
  );
}

function lines(current: Review, change: TurnChange, part: ChangePart, index: number): HTMLElement {
  const known = `${keyOf(change.path, index)}:${part.newStart}`;
  const before = current.drawn.get(known);
  if (before) return before;
  const wrap = (row: HTMLElement, line: number): HTMLElement => {
    const key = `${line}:${keyOf(change.path, index)}`;
    const place = h('div', { class: 'commented' }, row);
    const comment = (): Comment => current.comments.get(key) ?? { path: change.path, part: index, line, text: '' };
    const plus = h('button', { class: 'comment-line', label: `Comment on line ${numberOf(part, line)}`, click: () => edit() }, icon('plus', 12));
    const show = (): void => {
      place.replaceChildren(plus, row, ...(current.comments.has(key) ? [commentBox(comment().text, edit, remove)] : []));
    };
    const save = (text: string): void => {
      if (text) current.comments.set(key, { ...comment(), text });
      else current.comments.delete(key);
      show();
      redraw();
      plus.focus();
    };
    const remove = (): void => save('');
    const edit = (): void => {
      const editor = commentEditor(comment().text, save, () => {
        show();
        plus.focus();
      });
      place.replaceChildren(plus, row, editor);
      editor.querySelector('textarea')!.focus();
    };
    show();
    return place;
  };
  const el = diff([part], change.path, { width: widthOf(), wrap });
  current.drawn.set(known, el);
  return el;
}

function numberOf({ oldStart, newStart, lines: all }: ChangePart, line: number): number {
  const removed = all[line]![0] === '-';
  const counted = all.slice(0, line).filter((text) => text[0] !== (removed ? '+' : '-')).length;
  return (removed ? oldStart : newStart) + counted;
}

const commentBox = (text: string, edit: () => void, remove: () => void): HTMLElement =>
  h(
    'div',
    { class: 'line-comment' },
    h('div', { class: 'comment-text' }, text),
    h('div', { class: 'comment-actions' }, h('button', { click: edit }, 'Edit'), h('button', { click: remove }, 'Remove')),
  );

function commentEditor(text: string, save: (text: string) => void, cancel: () => void): HTMLElement {
  const box = h('textarea', { label: 'Comment for Claude' });
  box.value = text;
  box.rows = 2;
  box.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' && !sends(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') cancel();
    else save(box.value.trim());
  });
  const done = h('button', { click: () => save(box.value.trim()) }, 'Save');
  return h('div', { class: 'line-comment editing' }, box, h('div', { class: 'comment-actions' }, done, h('button', { click: cancel }, 'Cancel')));
}

function foot(current: Review): HTMLElement {
  const count = current.comments.size;
  const send = h('button', { class: 'primary', click: () => sendComments(current) }, `Send comment${count === 1 ? '' : 's'} to Claude`);
  send.dataset.key = 'send';
  return h('div', { class: 'review-foot' }, h('span', { class: 'review-count' }, `${count} comment${count === 1 ? '' : 's'}`), send);
}

export function commentMessage(comments: Comment[], items: TurnChange[]): Message {
  const files: Attachment[] = [];
  const said = comments.flatMap(({ path, part, line, text }) => {
    const found = items.find((change) => change.path === path)?.parts[part];
    const code = found?.lines[line];
    if (!found || code === undefined) return [];
    const at = numberOf(found, line);
    const here = code[0] !== '-' && !found.undone;
    const place = token(add(files, ranged({ name: nameOf(path), path, ...(here ? { from: at, to: at } : {}) })));
    const quoted = `\`${inert(code.slice(1).trim())}\``;
    return [`${here ? place : `${place}, the old line ${at}`} ${quoted}\n${text}`];
  });
  return { text: ['My comments on your changes:', ...said].join('\n\n'), files };
}

function sendComments(current: Review): void {
  closeDialog();
  if (state.away) return showNotice('Continue the session here first.');
  if (!leftRewind()) return;
  hand(commentMessage([...current.comments.values()], current.items));
  current.comments.clear();
  current.drawn.clear();
}
