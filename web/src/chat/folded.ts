import { h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';

export function folded(label: string, draw: () => Node[], opened: () => void = () => {}): [HTMLElement, HTMLElement] {
  const rest = h('div', { class: 'folded' });
  rest.hidden = true;
  const fill = (): void => {
    if (!rest.firstChild) rest.append(...draw());
  };
  const more = h('button', { class: 'fold-lines', click: () => {
    fill();
    more.remove();
    rest.replaceWith(...rest.childNodes);
    opened();
  } }, h('span', {}, label), icon('down', 11));
  more.addEventListener('peek', fill);
  return [more, rest];
}

export function setOpen(step: Element, open = !step.classList.contains('open')): boolean {
  step.classList.toggle('open', open);
  step.querySelector(':scope > .step-head')?.setAttribute('aria-expanded', String(open));
  return open;
}

export function peek(el: Element): void {
  for (const more of el.querySelectorAll('.fold-lines')) more.dispatchEvent(new Event('peek'));
}
