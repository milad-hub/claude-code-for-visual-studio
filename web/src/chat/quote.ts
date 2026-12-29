import { h } from '../ui/dom.ts';
import { popup } from '../ui/popup.ts';
import { quoted } from './quote-text.ts';

function selected(place: HTMLElement): { text: string; range: Range } | null {
  const selection = getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const start = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
  const answer = start?.closest<HTMLElement>('.answer');
  const text = String(selection).trim();
  if (!text || !answer || !place.contains(answer)) return null;
  if (answer.contains(range.endContainer)) return { text, range };
  const inside = range.cloneRange();
  inside.setEnd(answer, answer.childNodes.length);
  const words = (value: string): string => value.replace(/\s+/g, '');
  return words(range.toString()) === words(inside.toString()) ? { text, range: inside } : null;
}

interface Ask { label: string; name: string; about: string; run: (text: string) => void; on?: () => boolean }

export class QuoteBar {
  readonly el = h('div', { class: 'quote-bar', role: 'toolbar', label: 'Selected text' });
  private pressed = false;
  private text = '';

  constructor(
    private readonly place: HTMLElement,
    scroller: HTMLElement,
    private readonly usable: () => boolean,
    private readonly quote: (text: string) => void,
    private readonly asks: Ask[],
  ) {
    this.el.hidden = true;
    this.el.append(
      h('button', { title: 'Put it in the message box', click: () => this.use(this.quote) }, 'Quote'),
      ...this.asks.map(({ label, about, run }) => h('button', { title: about, click: () => this.use(run) }, label)),
    );
    this.el.addEventListener('mousedown', (event) => event.preventDefault());
    document.addEventListener('pointerdown', (event) => {
      if (this.el.contains(event.target as Node)) return;
      this.pressed = event.button === 0;
      this.hide();
    }, true);
    for (const end of ['pointerup', 'pointercancel'])
      document.addEventListener(end, () => {
        if (!this.pressed) return;
        this.pressed = false;
        setTimeout(() => this.draw());
      }, true);
    document.addEventListener('selectionchange', () => {
      if (!this.pressed) this.draw();
    });
    document.addEventListener('keydown', (event) => this.key(event), true);
    scroller.addEventListener('scroll', () => this.hide(), { passive: true });
    window.addEventListener('resize', () => this.hide());
    place.addEventListener('contextmenu', (event) => this.menu(event));
  }

  private use(run: (text: string) => void): void {
    const { text } = this;
    this.hide();
    run(quoted(text));
  }

  private offered(): Ask[] {
    return this.asks.filter(({ on }) => !on || on());
  }

  private hide(): void {
    this.el.hidden = true;
  }

  private draw(): void {
    const found = this.usable() ? selected(this.place) : null;
    if (!found) return this.hide();
    this.text = found.text;
    this.el.querySelectorAll('button').forEach((button, i) => (button.hidden = !!i && !this.offered().includes(this.asks[i - 1]!)));
    this.el.hidden = false;
    const lines = found.range.getClientRects();
    const [first, last] = [lines[0], lines[lines.length - 1]];
    if (!first || !last) return this.hide();
    const above = first.top - this.el.offsetHeight - 6;
    const top = above > 44 ? above : last.bottom + 6;
    this.el.style.left = `${Math.max(4, Math.min(first.left, innerWidth - this.el.offsetWidth - 4))}px`;
    this.el.style.top = `${Math.max(4, Math.min(top, innerHeight - this.el.offsetHeight - 4))}px`;
  }

  private key(event: KeyboardEvent): void {
    if (this.el.hidden || event.isComposing) return;
    if (event.key === 'Escape') this.hide();
    else if (event.key === 'Tab' && !event.shiftKey && !this.el.contains(document.activeElement)) this.el.querySelector('button')!.focus();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  private menu(event: MouseEvent): void {
    const found = this.usable() ? selected(this.place) : null;
    if (!found) return;
    event.preventDefault();
    this.text = found.text;
    this.hide();
    const copy = (): void => void navigator.clipboard.writeText(found.text);
    popup(event.clientX, event.clientY, 'Selected text', [
      [{ label: 'Copy', keys: 'Ctrl+C', run: copy }],
      [
        { label: 'Quote', run: () => this.use(this.quote) },
        ...this.offered().map(({ name, run }) => ({ label: name, run: () => this.use(run) })),
      ],
    ]);
  }
}
