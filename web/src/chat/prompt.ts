import { showDialog } from '../ui/dialog.ts';
import { direct } from '../ui/direction.ts';
import { h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { type Attachment, type Embedded, isPicture, pieces, token } from './attachments.ts';

export interface Prompt { id: string; text: string; files: Attachment[]; el: HTMLElement; first: boolean; line?: HTMLElement; dayBefore: number }
export interface Turn { prompt: string; next?: string; others: boolean }

export function userBubble(text: string, files: Attachment[]): HTMLElement {
  const content = h('div', { class: 'bubble-text' }, ...pieces(text, files).map((part) => (typeof part === 'string' ? part : fileLink(part))));
  direct(content);
  const pictures = files.filter(isPicture);
  const open = (): void => void (toggle.ariaExpanded = String(bubble.classList.toggle('open')));
  const toggle = h('button', { class: 'ghost bubble-toggle', label: 'Show the whole message', click: open }, icon('down'));
  toggle.ariaExpanded = 'false';
  const bubble = h(
    'div',
    { class: /^\/[\w:-]+(?:\s|$)/.test(text) ? 'bubble command' : 'bubble' },
    pictures.length > 0 && h('div', { class: 'bubble-images' }, ...pictures.map((file) => picture(file))),
    text.length > 0 && content,
    toggle,
  );
  return bubble;
}

const shownInHeading = 80;

export function promptHeading(text: string): HTMLElement {
  const [line = ''] = text.trim().split('\n');
  return h('h2', { class: 'unseen' }, `You: ${line.length > shownInHeading ? `${line.slice(0, shownInHeading)}…` : line || 'files'}`);
}

export function rewindButton(id: string, rewind: () => void): HTMLElement {
  const back = h(
    'button',
    { class: 'ghost bubble-rewind', label: 'Rewind to before this message', title: 'Rewind to before this message', click: rewind },
    icon('rewind'),
  );
  back.hidden = !id;
  return back;
}

export function noRewind(prompt: Prompt): void {
  prompt.id = '';
  prompt.el.querySelector<HTMLElement>('.bubble-rewind')!.hidden = true;
}

export function markLong(bubbles: HTMLElement[]): void {
  const long = bubbles.filter((bubble) => {
    const text = bubble.querySelector('.bubble-text');
    return !!text && text.scrollHeight > text.clientHeight + 1;
  });
  long.forEach((bubble) => bubble.classList.add('long'));
}

export function showPasted({ name, text = '' }: Attachment): void {
  showDialog({ name: 'pasted', title: name, draw: () => [h('pre', { class: 'pasted-text' }, text)] });
}

function fileLink(file: Attachment): HTMLElement {
  const label = token(file.name);
  if (file.text !== undefined) return h('button', { class: 'file-link', click: () => showPasted(file) }, label);
  if (!file.path) return h('span', { class: 'file-link' }, label);
  const link = h('a', { class: 'file-link' }, label);
  link.href = `${encodeURIComponent(file.path)}${file.from ? `#L${file.from}-${file.to}` : ''}`;
  return link;
}

export function picture(image: Embedded): HTMLImageElement {
  const el = h('img');
  el.src = `data:${image.mediaType};base64,${image.data}`;
  el.alt = 'Attached image';
  return el;
}
