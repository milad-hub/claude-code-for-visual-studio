import { calm, h } from './dom.ts';
import { icon, type IconName } from './icons.ts';

export interface Item {
  label: string;
  detail?: string;
  icon?: IconName;
  right?: Node | string;
  checked?: boolean;
  off?: string;
  keepOpen?: boolean;
  run?: () => void;
  key?: (event: KeyboardEvent) => boolean;
}

export interface Group { title?: string; items: Item[] }

interface Options {
  kind: 'model' | 'commands' | 'files' | 'modes' | 'sessions' | 'attach';
  label: string;
  groups: Group[];
  filter?: string;
  empty?: string;
  typed?: boolean;
  closed?: () => void;
}

export class Menu {
  private el: HTMLElement | null = null;
  private list = h('div', { class: 'menu-list' });
  private options: Options | null = null;
  private rows: { item: Item; el: HTMLElement }[] = [];
  private current = -1;
  private opener: HTMLElement | null = null;

  constructor(private readonly place: HTMLElement) {
    document.addEventListener('mousedown', (event) => {
      const target = event.target as Node;
      if (this.el && !this.el.contains(target) && !this.opener?.contains(target) && !(this.options?.typed && target instanceof HTMLTextAreaElement)) this.close();
    });
  }

  get kind(): Options['kind'] | null {
    return this.options?.kind ?? null;
  }

  open(options: Options, opener: HTMLElement | null = null): void {
    this.close();
    this.options = options;
    this.opener = opener;
    opener?.classList.add('active');
    opener?.setAttribute('aria-expanded', 'true');
    this.list = h('div', { class: 'menu-list', role: 'listbox', label: options.label });
    this.el = h('div', { class: `menu menu-${options.kind}`, role: 'dialog', label: options.label });
    if (options.filter && !options.typed) {
      const input = h('input', { class: 'menu-filter', label: options.filter });
      input.placeholder = options.filter;
      input.addEventListener('input', () => this.search(input.value));
      this.el.append(input);
    }
    this.el.append(this.list);
    this.el.addEventListener('keydown', (event) => this.key(event));
    this.place.append(this.el);
    this.draw('');
    if (!options.typed) (this.el.querySelector('input') ?? this.el).focus();
    if (!options.typed && !options.filter) {
      this.el.tabIndex = -1;
      this.el.focus();
    }
  }

  update(groups: Group[], query = ''): void {
    if (!this.options) return;
    this.options.groups = groups;
    const index = this.current;
    this.draw(query || (this.el?.querySelector('input')?.value ?? ''));
    if (!query) this.select(Math.min(index, this.rows.length - 1));
  }

  search(query: string): void {
    this.draw(query);
  }

  close(): void {
    if (!this.el) return;
    const { el, options, opener } = this;
    this.el = this.options = this.opener = null;
    this.rows = [];
    opener?.classList.remove('active');
    opener?.setAttribute('aria-expanded', 'false');
    el.inert = true;
    el.classList.add('leaving');
    setTimeout(() => el.remove(), calm() ? 0 : 110);
    options?.closed?.();
  }

  key(event: KeyboardEvent): boolean {
    const item = this.rows[this.current]?.item;
    if (item?.key?.(event)) {
      event.preventDefault();
      return true;
    }
    const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    const move = moves[event.key];
    if (move && this.rows.length) this.select((this.current + move + this.rows.length) % this.rows.length);
    else if (event.key === 'Enter' || (event.key === 'Tab' && this.options?.typed)) this.run(this.current);
    else if (event.key === 'Escape') this.close();
    else return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  }

  private draw(query: string): void {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    this.rows = [];
    this.list.replaceChildren();
    for (const group of this.options?.groups ?? []) {
      const items = group.items.filter((item) => words.every((word) => `${item.label} ${item.detail ?? ''}`.toLowerCase().includes(word)));
      if (!items.length) continue;
      const box = h('div', { class: 'menu-group', role: 'group' });
      if (group.title) box.append(h('div', { class: 'menu-title' }, group.title));
      for (const item of items) {
        const index = this.rows.length;
        const el = h(
          'div',
          { class: item.off ? 'menu-row off' : 'menu-row', role: 'option', title: item.off, click: () => this.run(index) },
          item.icon && h('span', { class: 'menu-icon' }, icon(item.icon)),
          h('span', { class: 'menu-label' }, item.label),
          item.detail && h('span', { class: 'menu-detail' }, item.detail),
          (item.right || item.checked) && h('span', { class: 'menu-right' }, item.checked ? icon('check') : item.right),
        );
        if (item.off) el.setAttribute('aria-disabled', 'true');
        el.addEventListener('mousemove', () => this.current !== index && this.select(index, false));
        this.rows.push({ item, el });
        box.append(el);
      }
      this.list.append(box);
    }
    if (!this.rows.length) this.list.append(h('div', { class: 'menu-empty' }, this.options?.empty ?? 'Nothing found'));
    this.select(this.rows.length ? 0 : -1);
  }

  private select(index: number, scroll = true): void {
    this.rows[this.current]?.el.classList.remove('selected');
    this.rows[this.current]?.el.removeAttribute('aria-selected');
    this.current = index;
    const row = this.rows[index]?.el;
    row?.classList.add('selected');
    row?.setAttribute('aria-selected', 'true');
    if (scroll) row?.scrollIntoView({ block: 'nearest' });
  }

  private run(index: number): void {
    const item = this.rows[index]?.item;
    if (!item?.run || item.off) return;
    if (!item.keepOpen) this.close();
    item.run();
  }
}
