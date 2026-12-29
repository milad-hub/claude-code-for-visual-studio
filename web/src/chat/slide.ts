import { h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';

export abstract class SlidePanel {
  readonly el: HTMLElement;
  protected readonly title = h('span', { class: 'aside-title' });
  protected readonly note = h('span', { class: 'aside-note' });
  protected small = false;
  private readonly fold = h('button', { class: 'ghost aside-fold' });

  constructor(
    label: string,
    protected readonly body: HTMLElement,
    private readonly left: () => void,
    ...tools: HTMLElement[]
  ) {
    const close = h('button', { class: 'ghost', title: 'Close', label: 'Close', click: () => this.close() }, icon('close', 14));
    const head = h('div', { class: 'aside-head' }, this.title, this.note, ...tools, this.fold, close);
    this.title.textContent = label;
    head.addEventListener('click', (event) => {
      const pressed = (event.target as Element).closest('button');
      if (!pressed || pressed === this.fold) this.minimize(!this.small);
    });
    this.el = h('div', { class: 'aside-panel', role: 'region', label }, head, body);
    this.el.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.isComposing || this.small) return;
      event.preventDefault();
      event.stopPropagation();
      this.minimize(true);
    });
    this.el.hidden = true;
  }

  open(focus = true): void {
    if (this.el.hidden) this.reset();
    this.el.hidden = false;
    this.minimize(false, focus);
  }

  close(focus = true): void {
    if (this.el.hidden) return;
    this.forget();
    this.el.hidden = true;
    if (focus) this.left();
  }

  protected abstract reset(): void;
  protected abstract forget(): void;
  protected abstract focus(): void;
  protected abstract drawNote(): void;

  protected finished(): void {
    this.el.classList.toggle('fresh', this.small);
    this.draw();
  }

  protected draw(): void {
    const label = this.small ? 'Open' : 'Minimize (Esc)';
    this.fold.dataset.tip = label;
    this.fold.setAttribute('aria-label', this.small ? 'Open' : 'Minimize');
    this.fold.setAttribute('aria-expanded', String(!this.small));
    this.fold.replaceChildren(icon(this.small ? 'up' : 'down', 14));
    this.drawNote();
  }

  private minimize(small: boolean, focus = true): void {
    this.small = small;
    this.body.inert = small;
    this.el.classList.toggle('small', small);
    if (!small) this.el.classList.remove('fresh');
    this.draw();
    if (!focus) return;
    if (small) this.left();
    else this.focus();
  }
}

export const dots = (): HTMLElement => h('span', { class: 'dots' }, h('i'), h('i'), h('i'));
