import { h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { renderMarkdown } from '../ui/markdown.ts';
import { say } from '../ui/say.ts';
import { sends } from '../ui/send-key.ts';
import { withQuote } from './quote-text.ts';
import { spokenText } from './spoken.ts';
import { type Exchange, sideQuestion, withEarlier } from './side-question.ts';

interface Waiting {
  question: string;
  place: HTMLElement;
}

export class AsidePanel {
  readonly el = h('div', { class: 'aside-panel', role: 'region', label: 'Side question' });
  private readonly note = h('span', { class: 'aside-note' });
  private readonly fold = h('button', { class: 'ghost aside-fold' });
  private readonly thread = h('div', { class: 'aside-thread' });
  private readonly input = h('textarea', { label: 'Side question' });
  private readonly submit = h('button', { class: 'ghost aside-send', title: 'Ask', label: 'Ask', click: () => this.fromInput() }, icon('send', 14));
  private readonly body = h('div', { class: 'aside-body' }, this.thread, h('div', { class: 'aside-form' }, this.input, this.submit));
  private readonly waiting = new Map<number, Waiting>();
  private answered: Exchange[] = [];
  private last = '';
  private run = 0;
  private small = false;

  constructor(
    private readonly send: (number: number, question: string) => boolean,
    private readonly left: () => void,
  ) {
    const close = h('button', { class: 'ghost', title: 'Close', label: 'Close', click: () => this.close() }, icon('close', 14));
    const head = h('div', { class: 'aside-head' }, h('span', { class: 'aside-title' }, 'Side question'), this.note, this.fold, close);
    head.addEventListener('click', (event) => {
      if (!close.contains(event.target as Node)) this.minimize(!this.small);
    });
    this.input.rows = 1;
    this.input.addEventListener('input', () => this.drawSubmit());
    this.input.addEventListener('keydown', (event) => {
      if (!sends(event)) return;
      event.preventDefault();
      this.fromInput();
    });
    this.el.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.isComposing || this.small) return;
      event.preventDefault();
      event.stopPropagation();
      this.minimize(true);
    });
    this.el.append(head, this.body);
    this.el.hidden = true;
  }

  open(): void {
    if (this.el.hidden) this.reset();
    this.el.hidden = false;
    this.minimize(false);
  }

  quote(text: string): void {
    this.open();
    this.input.value = withQuote(text, this.input.value);
    this.input.scrollTop = this.input.scrollHeight;
    this.drawSubmit();
  }

  ask(question: string): void {
    const number = this.run + 1;
    if (!this.send(number, withEarlier(question, this.answered))) return;
    this.open();
    this.run = number;
    this.last = question;
    const place = h('div', { class: 'aside-answer', role: 'group', label: 'Waiting for the answer' }, dots());
    this.waiting.set(number, { question, place });
    this.thread.append(h('div', { class: 'aside-exchange' }, h('div', { class: 'aside-question' }, question), place));
    this.thread.scrollTop = this.thread.scrollHeight;
    this.input.placeholder = 'Ask another side question…';
    this.draw();
  }

  answer(number: number, text: string, failed = false): void {
    const asked = this.waiting.get(number);
    if (!asked) return;
    this.waiting.delete(number);
    if (!failed) this.answered.push({ question: asked.question, answer: text });
    asked.place.classList.add(failed ? 'failed' : 'md');
    asked.place.removeAttribute('aria-label');
    asked.place.replaceChildren(failed ? text : renderMarkdown(text));
    say(`Side question: ${spokenText(asked.place)}`);
    const exchange = asked.place.parentElement!;
    if (!exchange.nextSibling) this.thread.scrollTop = exchange.offsetTop;
    this.el.classList.toggle('fresh', this.small);
    this.draw();
  }

  stop(problem = 'Stopped.'): void {
    for (const number of [...this.waiting.keys()]) this.answer(number, problem, true);
  }

  close(focus = true): void {
    if (this.el.hidden) return;
    this.waiting.clear();
    this.el.hidden = true;
    if (focus) this.left();
  }

  private fromInput(): void {
    const text = this.input.value.trim();
    const question = (sideQuestion.exec(text)?.[1] ?? text).trim();
    if (!question) return;
    const before = this.run;
    this.ask(question);
    if (this.run === before) return;
    this.input.value = '';
    this.drawSubmit();
  }

  private minimize(small: boolean): void {
    this.small = small;
    this.body.inert = small;
    this.el.classList.toggle('small', small);
    if (!small) this.el.classList.remove('fresh');
    this.draw();
    if (small) this.left();
    else this.input.focus({ preventScroll: true });
  }

  private reset(): void {
    this.answered = [];
    this.last = '';
    this.thread.replaceChildren();
    this.input.value = '';
    this.input.placeholder = 'Ask a quick side question…';
    this.el.classList.remove('fresh');
    this.drawSubmit();
  }

  private drawSubmit(): void {
    this.submit.disabled = !this.input.value.trim();
  }

  private draw(): void {
    const label = this.small ? 'Open' : 'Minimize (Esc)';
    this.fold.dataset.tip = label;
    this.fold.setAttribute('aria-label', this.small ? 'Open' : 'Minimize');
    this.fold.setAttribute('aria-expanded', String(!this.small));
    this.fold.replaceChildren(icon(this.small ? 'up' : 'down', 14));
    if (!this.small) return this.note.replaceChildren('Not part of this session');
    this.note.replaceChildren(this.waiting.size ? dots() : '', this.el.classList.contains('fresh') ? `Answered: ${this.last}` : this.last);
  }
}

const dots = (): HTMLElement => h('span', { class: 'dots' }, h('i'), h('i'), h('i'));
