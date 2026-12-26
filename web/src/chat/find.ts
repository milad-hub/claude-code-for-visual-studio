import { h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { matches, wall } from './matches.ts';

const skipped = 'button.older, .footer, .undo-change, svg';

const watched = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] };

export class FindBar {
  readonly el: HTMLElement;
  private readonly input = h('input', { label: 'Find in chat' });
  private readonly count = h('span', { class: 'find-count', role: 'status' });
  private readonly hint = h('div', { class: 'find-hint' });
  private readonly observer = new MutationObserver(() => {
    this.timer ??= window.setTimeout(() => {
      this.timer = undefined;
      this.search(false);
    }, 200);
  });
  private timer?: number;
  private found: Range[] = [];
  private at = -1;

  constructor(
    private readonly place: HTMLElement,
    private readonly scroller: HTMLElement,
    private readonly older: () => (() => void) | undefined,
    private readonly closed: () => void,
  ) {
    this.input.placeholder = 'Find in chat';
    this.input.addEventListener('input', () => this.search(true));
    const button = (label: string, name: 'up' | 'down' | 'close', click: () => void): HTMLElement =>
      h('button', { class: 'ghost', label, title: label, click }, icon(name, 14));
    const buttons = [
      button('Previous match (Shift+Enter)', 'up', () => this.step(-1)),
      button('Next match (Enter)', 'down', () => this.step(1)),
      button('Close (Esc)', 'close', () => this.close()),
    ];
    this.el = h('div', { role: 'search' }, h('div', { class: 'find-row' }, this.input, this.count, ...buttons), this.hint);
    this.el.id = 'find';
    this.el.hidden = true;
    this.el.addEventListener('keydown', (event) => {
      if (event.isComposing) return;
      if (event.key === 'Escape') this.close();
      else if (event.key === 'Enter' && event.target === this.input) this.step(event.shiftKey ? -1 : 1);
      else return;
      event.preventDefault();
      event.stopPropagation();
    });
  }

  open(): void {
    const selected = String(getSelection()).trim();
    const usable = selected && !selected.includes('\n') && selected.length < 100;
    if (usable && this.place.contains(getSelection()!.anchorNode)) this.input.value = selected;
    if (this.el.hidden) this.observer.observe(this.place, watched);
    this.el.hidden = false;
    this.input.focus();
    this.input.select();
    this.search(true);
  }

  close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.observer.disconnect();
    clearTimeout(this.timer);
    this.timer = undefined;
    this.found = [];
    CSS.highlights.delete('found');
    CSS.highlights.delete('found-now');
    this.closed();
  }

  private search(fresh: boolean): void {
    if (this.el.hidden) return;
    this.found = this.ranges(this.input.value);
    if (fresh) {
      const top = this.scroller.getBoundingClientRect().top;
      const seen = this.found.findIndex((range) => range.getBoundingClientRect().bottom > top);
      this.at = seen < 0 ? 0 : seen;
    }
    this.at = Math.min(this.at, this.found.length - 1);
    if (this.at < 0 && this.found.length) this.at = 0;
    this.draw(fresh);
  }

  private step(by: number): void {
    if (!this.found.length) return;
    this.at = (this.at + by + this.found.length) % this.found.length;
    this.draw(true);
  }

  private draw(scroll: boolean): void {
    CSS.highlights.set('found', new Highlight(...this.found));
    const now = this.found[this.at];
    const current = new Highlight(...(now ? [now] : []));
    current.priority = 1;
    CSS.highlights.set('found-now', current);
    const place = now ? `${this.at + 1} of ${this.found.length}${this.found.length === 1000 ? '+' : ''}` : 'No results';
    this.count.textContent = this.input.value.trim() ? place : '';
    const more = this.older();
    const folded = !!this.place.querySelector('.step:not(.open) > button');
    const showMore = (): void => {
      more!();
      this.search(true);
      this.input.focus();
    };
    this.hint.replaceChildren();
    if (folded) this.hint.append(h('span', {}, 'Folded steps are not searched.'));
    if (more) this.hint.append(h('button', { click: showMore }, 'Show older messages'));
    this.hint.hidden = !this.hint.firstChild;
    if (scroll && now) this.show(now);
  }

  private show(range: Range): void {
    range.startContainer.parentElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const [at, view] = [range.getBoundingClientRect(), this.scroller.getBoundingClientRect()];
    if (at.top < view.top + 70 || at.bottom > view.bottom - 20) this.scroller.scrollBy({ top: at.top - view.top - view.height / 2 });
  }

  private ranges(query: string): Range[] {
    if (!query.trim()) return [];
    const nodes: { node: Text; from: number }[] = [];
    const blocks = new Map<Element, Element | null>();
    const find = (el: Element): Element | null => {
      if (!el.checkVisibility() || el.closest(skipped)) return null;
      const inline = getComputedStyle(el).display.startsWith('inline');
      return inline && el.parentElement ? blockOf(el.parentElement) : el;
    };
    const blockOf = (el: Element): Element | null => {
      if (!blocks.has(el)) blocks.set(el, find(el));
      return blocks.get(el)!;
    };
    const walker = document.createTreeWalker(this.place, NodeFilter.SHOW_TEXT);
    let text = '';
    let last: Element | null = null;
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      const block = blockOf(node.parentElement!);
      if (!block) continue;
      if (block !== last) text += wall;
      last = block;
      nodes.push({ node, from: text.length });
      text += node.data;
    }
    let index = 0;
    const place = (at: number, end: boolean): [Text, number] => {
      while (index + 1 < nodes.length && (end ? nodes[index + 1]!.from < at : nodes[index + 1]!.from <= at)) index++;
      return [nodes[index]!.node, at - nodes[index]!.from];
    };
    return matches(text, query).map(([from, to]) => {
      const range = new Range();
      range.setStart(...place(from, false));
      range.setEnd(...place(to, true));
      return range;
    });
  }
}
