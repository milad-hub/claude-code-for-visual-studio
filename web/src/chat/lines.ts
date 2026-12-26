import { finishedLength } from '../ui/blocks.ts';
import { type Child, h, timeText } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { copyText, renderMarkdown } from '../ui/markdown.ts';
import { isBookmarked } from './bookmarks.ts';

export interface TextRow { el: HTMLElement; text: string; id: string; finished?: { length: number; nodes: number } }

export const dayText = (time: number): string =>
  new Date(time).toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(new Date(time).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  });
export const divider = (label: Child): HTMLElement => h('div', { class: 'divider' }, h('i', {}), label, h('i', {}));

export function draw(row: TextRow, later = false): void {
  row.el.dataset.source = row.text;
  row.el.replaceChildren(renderMarkdown(row.text, later));
}

export function drawGrowing(row: TextRow): void {
  const { el } = row;
  el.dataset.source = row.text;
  const finished = (row.finished ??= { length: 0, nodes: 0 });
  const rest = row.text.replace(/\r\n?/g, '\n').slice(finished.length);
  const ready = finishedLength(rest);
  while (el.childNodes.length > finished.nodes) el.lastChild!.remove();
  if (ready) {
    el.append(renderMarkdown(rest.slice(0, ready)));
    finished.length += ready;
    finished.nodes = el.childNodes.length;
  }
  el.append(renderMarkdown(rest.slice(ready)));
}

export function summaryToggle(label: string, text: string): { button: HTMLElement; box: HTMLElement } {
  const box = h('div', { class: 'compact-summary md' });
  box.hidden = true;
  const button = h('button', { click: () => {
    if (!box.firstChild) box.append(renderMarkdown(text));
    box.hidden = !box.hidden;
    button.ariaExpanded = String(!box.hidden);
  } }, label, icon('right', 11));
  button.ariaExpanded = 'false';
  return { button, box };
}

export function failureLine(text: string): HTMLElement {
  const [, what, rest] = /^([^:\n]{1,60})(: [\s\S]+)$/.exec(text) ?? [];
  return h('div', { class: 'step failed failure' }, what ? h('strong', {}, what) : text, rest);
}

export function taskNotice(title: string, status: string, agent: boolean, about: string): HTMLElement {
  const names: Record<string, string> = { completed: 'Finished', failed: 'Failed', killed: 'Stopped', stopped: 'Stopped' };
  return h(
    'div',
    { class: 'step-notice', title: about },
    icon('info', 13),
    h('span', { class: 'step-title' }, h('b', {}, agent ? 'Agent' : 'Command'), ` “${title}”`),
    h('span', { class: status === 'failed' ? 'count bad' : 'count' }, names[status] ?? 'Finished'),
  );
}

export function thinkingStep(label: string, text: string): HTMLElement {
  const detail = h('div', { class: 'detail thinking-text' });
  const row = h('div', { class: 'step thinking' });
  const head = h('button', { class: 'step-head', click: () => row.classList.toggle('open') }, h('span', {}, label));
  head.disabled = !text;
  if (text) detail.append(renderMarkdown(text));
  row.append(head, detail);
  return row;
}

export function thoughtNote(text: string): HTMLElement {
  const note = h('div', { class: 'step update md' }, renderMarkdown(text));
  (note.lastElementChild ?? note).append(h('span', { class: 'muted' }, ' · summary'));
  return note;
}

export function footer(row: TextRow, time: number | undefined, bookmark: () => boolean): HTMLElement {
  const at = Number(row.el.dataset.time) || time;
  const copy = h('button', { class: 'ghost', label: 'Copy response', title: 'Copy response', click: () => copyText(row.text, copy) }, icon('copy'));
  const save = h(
    'button',
    { class: 'ghost', label: 'Bookmark response', title: 'Bookmark response', click: () => (save.classList.add('pressed'), mark(bookmark())) },
    icon('bookmark'),
  );
  const mark = (on: boolean): void => void save.classList.toggle('on', on);
  mark(isBookmarked(row.id));
  return h('div', { class: 'footer' }, copy, save, h('span', { class: 'time' }, at ? timeText(at) : ''));
}
