import type { Adviser, ConsultChoice, HostMessage } from '../host.ts';
import { type Child, h, spanText } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { renderOutside } from '../ui/markdown.ts';
import { say } from '../ui/say.ts';
import { choiceText } from './consult-choice.ts';
import type { ConsultWish } from './consult.ts';
import { dots, SlidePanel } from './slide.ts';

type News<K> = Extract<HostMessage, { kind: K }>;

interface Hooks {
  advisers: () => Adviser[];
  choice: (action: string) => ConsultChoice;
  label: (action: string) => string;
  start: (wish: ConsultWish) => void;
  stop: () => void;
  another: () => void;
  change: (action: string, what: 'ai' | 'model') => void;
  left: () => void;
}

const mostSteps = 100;
const pause = 150;
const stopped = 'You stopped it. Claude goes on without this opinion.';
const ofModel = new Set(['model', 'effort', 'long', 'picture']);
const missed = 'Claude finished without asking the other AI.';

export class ConsultPanel extends SlidePanel {
  private readonly now = h('span', { class: 'consult-now' });
  private readonly steps = h('ol', { class: 'consult-steps', label: 'What it did' });
  private readonly answer = h('div', { class: 'md consult-answer' });
  private readonly time: HTMLElement;
  private readonly stop: HTMLElement;
  private wish: ConsultWish | null = null;
  private run = 0;
  private count = 0;
  private who = '';
  private since = 0;
  private text = '';
  private drawing = 0;

  constructor(private readonly hooks: Hooks) {
    const time = h('span', { class: 'consult-time' });
    const title = 'Stop the other AI. Claude goes on without it';
    const stop = h('button', { class: 'ghost consult-stop', title, label: 'Stop the other AI', click: hooks.stop }, icon('stop', 14));
    super('Second opinion', h('div', { class: 'aside-body consult' }), hooks.left, time, stop);
    this.time = time;
    this.stop = stop;
  }

  get waits(): boolean {
    return !!this.wish && !this.run;
  }

  get busy(): boolean {
    return !!this.run || this.waits;
  }

  asked(wish: ConsultWish): void {
    if (this.run) return;
    this.begin(wish.action, choiceText(this.hooks.advisers(), this.hooks.choice(wish.action)));
    this.wish = wish;
    this.body.replaceChildren(this.line(dots(), 'Claude writes the question first'));
    this.draw();
  }

  started({ number, action, provider, model, effort, question, pictures }: News<'consultStarted'>): void {
    const { wish } = this;
    const choice = { provider: provider.id, ...(model && { model }), ...(effort && { effort }) };
    this.begin(action, choiceText([...this.hooks.advisers(), { ...provider, about: '', installed: true }], choice));
    this.run = number;
    this.wish = wish ?? { action, text: '' };
    this.since = Date.now();
    this.now.replaceChildren(dots(), 'Reads the question');
    this.body.replaceChildren(
      h(
        'div',
        { class: 'aside-thread', role: 'group', label: 'What it says' },
        h(
          'details',
          { class: 'consult-work' },
          h('summary', {}, this.now, icon('right', 12)),
          h('div', { class: 'consult-label' }, pictures ? `Claude asked, with ${pictures === 1 ? '1 picture' : `${pictures} pictures`}` : 'Claude asked'),
          h('div', { class: 'consult-asked' }, question),
          this.steps,
        ),
        this.answer,
      ),
    );
    say(`${provider.name} is asked for a second opinion.`);
    this.stop.hidden = false;
    this.tick();
  }

  news({ number, step, text }: News<'consultNews'>): void {
    if (number !== this.run) return;
    if (step) {
      this.count += 1;
      this.now.replaceChildren(dots(), step);
      this.steps.append(h('li', {}, step));
      if (this.steps.children.length > mostSteps) this.steps.firstChild!.remove();
    }
    if (!text) return;
    if (!this.text) this.now.replaceChildren(dots(), 'Writes the answer');
    this.text += text;
    this.drawing ||= window.setTimeout(() => this.drawText(), pause);
  }

  ended({ number, state, text, changed, problem, detail }: News<'consultEnded'>): void {
    if (number !== this.run) return;
    const took = spanText(Date.now() - this.since);
    this.run = 0;
    if (state === 'done') this.text = text;
    this.drawText();
    this.stop.hidden = true;
    this.now.replaceChildren(this.count ? `${this.count} ${this.count === 1 ? 'step' : 'steps'} and the question` : 'The question Claude wrote');
    this.time.textContent = { done: `Answered in ${took}`, failed: 'No answer', stopped: `Stopped after ${took}` }[state];
    if (state === 'done') this.answered(changed ? 'Files changed meanwhile. Claude checks each point' : 'Claude checks each point now');
    else this.failed(state === 'stopped' ? stopped : text, state === 'failed' ? (problem ?? 'other') : '', detail);
    say(`Second opinion: ${this.who}. ${this.time.textContent}.`);
    this.finished();
  }

  missed(): void {
    if (!this.waits || this.el.hidden) return;
    this.time.textContent = 'Not asked';
    this.body.replaceChildren();
    this.failed(missed);
    this.finished();
  }

  gone(): void {
    if (this.waits) this.close(false);
  }

  tick(): void {
    if (this.run) this.time.textContent = spanText(Date.now() - this.since);
  }

  protected reset(): void {
    this.clear();
    this.body.replaceChildren();
  }

  protected forget(): void {
    this.wish = null;
  }

  protected focus(): void {
    this.body.querySelector<HTMLElement>('button, summary')?.focus({ preventScroll: true });
  }

  protected drawNote(): void {
    this.note.replaceChildren(this.small && this.busy ? dots() : '', this.who);
  }

  private begin(action: string, who: string): void {
    this.open(false);
    this.clear();
    this.title.textContent = this.hooks.label(action);
    this.who = who;
  }

  private clear(): void {
    this.run = this.count = 0;
    this.wish = null;
    this.text = this.time.textContent = '';
    this.stop.hidden = true;
    window.clearTimeout(this.drawing);
    this.drawing = 0;
    this.steps.replaceChildren();
    this.answer.replaceChildren();
    this.el.classList.remove('fresh');
  }

  private line(...parts: Child[]): HTMLElement {
    return h('div', { class: 'consult-line' }, ...parts);
  }

  private button(text: string, click: () => void): HTMLElement {
    return h('button', { class: 'dialog-button', click }, text);
  }

  private leave(next: () => void): () => void {
    return () => {
      this.close(false);
      next();
    };
  }

  private answered(text: string): void {
    this.wish = null;
    this.body.append(this.line(h('span', { class: 'consult-said' }, text), this.button('Ask again', this.leave(this.hooks.another))));
  }

  private failed(text: string, problem = '', detail = ''): void {
    const { wish } = this;
    const what = ofModel.has(problem) ? 'model' : 'ai';
    const change = (): void => this.hooks.change(wish?.action ?? 'ask', what);
    this.wish = null;
    this.body.append(
      this.line(
        problem && h('span', { class: 'consult-bad' }, icon('warning', 14)),
        h('span', { class: 'consult-said strong' }, text, detail && h('span', { class: 'consult-detail' }, detail)),
        problem && this.button(what === 'model' ? 'Change model' : 'Change AI', this.leave(change)),
        this.button('Try again', () => wish && this.hooks.start(wish)),
      ),
    );
  }

  private drawText(): void {
    window.clearTimeout(this.drawing);
    this.drawing = 0;
    const place = this.body.querySelector('.aside-thread');
    const follow = !!place && place.scrollHeight - place.scrollTop - place.clientHeight < 40;
    this.answer.replaceChildren(renderOutside(this.text));
    if (follow && this.run) place.scrollTop = place.scrollHeight;
  }
}
