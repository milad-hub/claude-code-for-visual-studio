import { showDialog } from './dialog.ts';
import { h } from './dom.ts';

export interface Picture { source: string; title: string; size?: { width: number; height: number } }

const highest = 480;

const image = ({ source, title }: Picture): HTMLImageElement => {
  const el = h('img');
  el.alt = title;
  el.src = source;
  return el;
};

export function thumbnail(picture: Picture): HTMLElement {
  const open = (): void => showDialog({ name: 'picture', title: picture.title, draw: () => [h('div', { class: 'big-picture' }, image(picture))] });
  const small = image(picture);
  const button = h('button', { class: 'thumbnail', label: `${picture.title}, show it bigger`, click: open }, small);
  if (picture.size) {
    const { width, height } = picture.size;
    const scale = Math.min(1, highest / height);
    small.width = Math.ceil(width * scale);
    small.height = Math.ceil(height * scale);
    return button;
  }
  button.hidden = true;
  const show = (): void => {
    button.hidden = false;
    document.dispatchEvent(new Event('grow'));
  };
  small.decode().then(show, show);
  return button;
}
