import { h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { say } from '../ui/say.ts';
import { setOpen } from './folded.ts';
import { matches, most, wall } from './matches.ts';

interface Searched {
  readonly el: HTMLElement;
  drawFolded(query: string): void;
  olderMatches(query: string): number;
  showOlderMatch(query: string): void;
}

const folds = '.folded[hidden], .step:not(.open) > .detail';
const skipped = 'button.older, .unseen, .fold-lines, .footer, .undo-change, svg';

const watched = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] };

const closedAround = ({ startContainer }: Range): Element | null => startContainer.parentElement!.closest(folds);

function isReachable(el: Element): boolean {
  if (el.checkVisibility()) return true;
  if (!el.closest(folds)) return false;
  for (let at: Element | null = el; at; at = at.parentElement) if (getComputedStyle(at).display === 'none' && !at.matches(folds)) return false;
  return true;
}

export class FindBar {
  readonly el: HTMLElement;
  private readonly input = h('input', { label: 'Find in chat' });
  private readonly count = h('span', { class: 'find-count' });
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
    private readonly chat: Searched,
    private readonly scroller: HTMLElement,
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
    this.look(usable && this.chat.el.contains(getSelection()!.anchorNode) ? selected : this.input.value);
  }

  look(query: string): void {
    this.input.value = query;
    if (this.el.hidden) this.observer.observe(this.chat.el, watched);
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
    this.collect();
    if (fresh) {
      const top = this.scroller.getBoundingClientRect().top;
      const seen = this.found.findIndex((range) => (closedAround(range)?.parentElement ?? range).getBoundingClientRect().bottom > top);
      this.at = seen < 0 ? 0 : seen;
    }
    this.at = Math.min(this.at, this.found.length - 1);
    if (this.at < 0 && this.found.length) this.at = 0;
    this.draw(fresh);
  }

  private collect(): void {
    const query = this.input.value;
    if (query.trim()) this.chat.drawFolded(query);
    this.found = this.ranges(query);
  }

  private showOlder(): void {
    const query = this.input.value;
    const first = this.chat.el.querySelector('.turn');
    let at = -1;
    while (at < 0 && this.chat.olderMatches(query)) {
      this.chat.showOlderMatch(query);
      this.collect();
      at = this.found.findLastIndex(({ startContainer }) => !first || first.compareDocumentPosition(startContainer) & Node.DOCUMENT_POSITION_PRECEDING);
    }
    this.at = at < 0 ? Math.min(0, this.found.length - 1) : at;
    this.draw(true);
  }

  private step(by: number): void {
    if ((!this.found.length || (by < 0 && !this.at)) && this.chat.olderMatches(this.input.value)) return this.showOlder();
    if (!this.found.length) return;
    this.at = (this.at + by + this.found.length) % this.found.length;
    this.draw(true);
  }

  private draw(scroll: boolean): void {
    if (scroll && this.found[this.at]) this.unfold(this.found[this.at]!);
    CSS.highlights.set('found', new Highlight(...this.found));
    const now = this.found[this.at];
    const current = new Highlight(...(now ? [now] : []));
    current.priority = 1;
    CSS.highlights.set('found-now', current);
    const older = this.input.value.trim() ? this.chat.olderMatches(this.input.value) : 0;
    const none = older ? 'None here' : 'No results';
    const place = now ? `${this.at + 1} of ${this.found.length}${this.found.length === most ? '+' : ''}` : none;
    const counted = this.input.value.trim() ? place : '';
    if (counted !== this.count.textContent) say(counted);
    this.count.textContent = counted;
    const showMore = (): void => {
      this.showOlder();
      this.input.focus();
    };
    this.hint.replaceChildren(...(older ? [h('button', { click: showMore }, `About ${older.toLocaleString('en')} more in older messages`)] : []));
    this.hint.hidden = !older;
    if (scroll && now) this.show(now);
  }

  private unfold(range: Range): void {
    for (let closed = closedAround(range); closed; closed = closedAround(this.found[this.at] ?? range)) {
      if (closed.matches('.folded')) (closed.previousElementSibling as HTMLElement).click();
      else setOpen(closed.parentElement!, true);
      this.found = this.ranges(this.input.value);
    }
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
      if (el.closest(skipped) || !isReachable(el)) return null;
      const inline = getComputedStyle(el).display.startsWith('inline');
      return inline && el.parentElement ? blockOf(el.parentElement) : el;
    };
    const blockOf = (el: Element): Element | null => {
      if (!blocks.has(el)) blocks.set(el, find(el));
      return blocks.get(el)!;
    };
    const walker = document.createTreeWalker(this.chat.el, NodeFilter.SHOW_TEXT);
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
