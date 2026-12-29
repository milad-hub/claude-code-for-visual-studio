import { h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { sends } from '../ui/send-key.ts';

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

export function takeComments(place: HTMLElement, label: string, text: () => string, keep: (text: string) => void): void {
  const plus = h('button', { class: 'comment-line', label, click: () => edit() }, icon('plus', 12));
  let box: HTMLElement | undefined;
  const put = (next?: HTMLElement): void => {
    box?.remove();
    box = next;
    if (next) place.insertBefore(next, place.querySelector(':scope > ul, :scope > ol'));
  };
  const show = (): void => put(text() ? commentBox(text(), edit, () => save('')) : undefined);
  const leave = (): void => {
    show();
    plus.focus();
  };
  const save = (said: string): void => {
    keep(said);
    leave();
  };
  const edit = (): void => {
    const editor = commentEditor(text(), save, leave);
    put(editor);
    editor.querySelector('textarea')!.focus();
  };
  place.classList.add('commented');
  place.prepend(plus);
  show();
}
