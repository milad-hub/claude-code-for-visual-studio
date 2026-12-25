import { h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { renderMarkdown } from '../ui/markdown.ts';

export const sideQuestion = /^\/btw(?:\s+([\s\S]*))?$/;

export class AsidePanel {
  readonly el = h('div', { class: 'aside-panel', role: 'region', label: 'Side question' });
  private run = 0;
  private waiting = false;

  constructor(
    private readonly send: (number: number, question: string) => void,
    private readonly closed: () => void,
  ) {
    this.el.hidden = true;
    this.el.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      this.close();
    });
  }

  open(): void {
    const input = h('input', { label: 'Side question' });
    input.placeholder = 'Ask a quick side question…';
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing || !input.value.trim()) return;
      event.preventDefault();
      this.ask(input.value.trim());
      this.closed();
    });
    this.run++;
    this.waiting = false;
    this.show(input);
    input.focus();
  }

  ask(question: string): void {
    this.waiting = true;
    this.show(h('div', { class: 'aside-question' }, question), h('div', { class: 'aside-answer', role: 'status', label: 'Waiting for the answer' }, h('span', { class: 'dots' }, h('i', {}), h('i', {}), h('i', {}))));
    this.send(++this.run, question);
  }

  answer(number: number, text: string, failed = false): void {
    if (!this.waiting || number !== this.run) return;
    this.waiting = false;
    const place = this.el.querySelector('.aside-answer')!;
    place.classList.toggle('failed', failed);
    place.classList.add('md');
    place.removeAttribute('aria-label');
    place.replaceChildren(failed ? text : renderMarkdown(text));
  }

  stop(problem = ''): void {
    if (!this.waiting) return;
    if (problem) this.answer(this.run, problem, true);
    else this.close(false);
  }

  close(focus = true): void {
    if (this.el.hidden) return;
    this.waiting = false;
    this.run++;
    this.el.hidden = true;
    this.el.replaceChildren();
    if (focus) this.closed();
  }

  private show(...content: HTMLElement[]): void {
    this.el.hidden = false;
    this.el.replaceChildren(h('div', { class: 'aside-head' }, h('span', {}, 'Side question'), h('span', { class: 'muted' }, 'Not part of this session'), h('button', { class: 'ghost', label: 'Close', title: 'Close (Esc)', click: () => this.close() }, icon('close', 14))), ...content);
  }
}
