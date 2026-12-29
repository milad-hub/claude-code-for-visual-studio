import { h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { renderMarkdown } from '../ui/markdown.ts';
import { say } from '../ui/say.ts';
import { sends } from '../ui/send-key.ts';
import { withQuote } from './quote-text.ts';
import { spokenText } from './spoken.ts';
import { type Exchange, sideQuestion, withEarlier } from './side-question.ts';
import { dots, SlidePanel } from './slide.ts';

interface Waiting {
  question: string;
  place: HTMLElement;
}

export class AsidePanel extends SlidePanel {
  private readonly thread: HTMLElement;
  private readonly input = h('textarea', { label: 'Side question' });
  private readonly submit = h('button', { class: 'ghost aside-send', title: 'Ask', label: 'Ask', click: () => this.fromInput() }, icon('send', 14));
  private readonly waiting = new Map<number, Waiting>();
  private answered: Exchange[] = [];
  private last = '';
  private run = 0;

  constructor(
    private readonly send: (number: number, question: string) => boolean,
    left: () => void,
  ) {
    const thread = h('div', { class: 'aside-thread' });
    const form = h('div', { class: 'aside-form' });
    super('Side question', h('div', { class: 'aside-body' }, thread, form), left);
    this.thread = thread;
    form.append(this.input, this.submit);
    this.input.rows = 1;
    this.input.addEventListener('input', () => this.drawSubmit());
    this.input.addEventListener('keydown', (event) => {
      if (!sends(event)) return;
      event.preventDefault();
      this.fromInput();
    });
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
    this.finished();
  }

  stop(problem = 'Stopped.'): void {
    for (const number of [...this.waiting.keys()]) this.answer(number, problem, true);
  }

  protected forget(): void {
    this.waiting.clear();
  }

  protected focus(): void {
    this.input.focus({ preventScroll: true });
  }

  protected reset(): void {
    this.answered = [];
    this.last = '';
    this.thread.replaceChildren();
    this.input.value = '';
    this.input.placeholder = 'Ask a quick side question…';
    this.el.classList.remove('fresh');
    this.drawSubmit();
  }

  protected drawNote(): void {
    if (!this.small) return this.note.replaceChildren('Not part of this session');
    this.note.replaceChildren(this.waiting.size ? dots() : '', this.el.classList.contains('fresh') ? `Answered: ${this.last}` : this.last);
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

  private drawSubmit(): void {
    this.submit.disabled = !this.input.value.trim();
  }
}
