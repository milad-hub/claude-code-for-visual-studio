import { post } from '../host.ts';
import { h } from './dom.ts';
import { icon } from './icons.ts';

let editor: string | null = null;

function aim(button: HTMLElement): void {
  button.dataset.tip = editor ? `Insert at the cursor in ${editor}` : 'Open a file in the editor to insert this code';
  button.ariaDisabled = editor ? null : 'true';
}

export function insertButton(text: () => string): HTMLElement {
  const button = h('button', { class: 'ghost insert-code', label: 'Insert at cursor', click: () => {
    if (editor) post({ kind: 'insertCode', text: text() });
  } }, icon('insert'));
  aim(button);
  return button;
}

export function aimAt(name: string | null): void {
  if (name === editor) return;
  editor = name;
  document.querySelectorAll<HTMLElement>('.insert-code').forEach(aim);
}
