import { calm, h } from './dom.ts';
import { icon, type IconName } from './icons.ts';

export interface Item {
  label: string;
  detail?: string;
  icon?: IconName;
  right?: Node | string;
  checked?: boolean;
  current?: boolean;
  quiet?: boolean;
  off?: string;
  tip?: string;
  keepOpen?: boolean;
  run?: () => void;
  key?: (event: KeyboardEvent, at: DOMRect) => boolean;
  menu?: (x: number, y: number) => void;
}

export interface Group { title?: string; hint?: () => Node; items: Item[] }

interface Options {
  kind: 'model' | 'commands' | 'files' | 'modes' | 'sessions' | 'attach' | 'styles' | 'changes';
  label: string;
  groups: Group[];
  refresh?: () => void;
  filter?: string;
  empty?: string;
  typed?: boolean;
  tab?: string | Node;
  tools?: Node;
  top?: Node;
  closed?: () => void;
}

let keyboard = false;
document.addEventListener('keydown', () => (keyboard = true), true);
document.addEventListener('mousedown', () => (keyboard = false), true);

export class Menu {
  private el: HTMLElement | null = null;
  private list = h('div', { class: 'menu-list' });
  private options: Options | null = null;
  private rows: { item: Item; el: HTMLElement }[] = [];
  private current = -1;
  private keys = false;
  private opener: HTMLElement | null = null;

  constructor(private readonly place: HTMLElement) {
    document.addEventListener('mousedown', (event) => {
      const target = event.target as Node;
      if (target instanceof Element && target.closest('#dialog-place')) return;
      if (this.el && !this.el.contains(target) && !this.opener?.contains(target) && !(this.options?.typed && target instanceof HTMLTextAreaElement)) this.close();
    });
  }

  get kind(): Options['kind'] | null {
    return this.options?.kind ?? null;
  }

  get untouched(): boolean {
    return this.current <= 0;
  }

  get typed(): boolean {
    return !!this.options?.typed;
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
      this.el.append(options.tab ? h('div', { class: 'menu-head' }, h('span', { class: 'menu-tab' }, options.tab), h('label', { class: 'menu-search' }, icon('search'), input), options.tools) : input);
    }
    if (options.top) this.el.append(options.top);
    this.el.append(this.list);
    this.list.addEventListener('mouseleave', () => {
      if (!this.keys) this.select(options.typed && this.rows.length ? 0 : -1, !!options.typed);
    });
    this.el.addEventListener('keydown', (event) => this.key(event));
    this.place.append(this.el);
    this.draw('');
    if (!options.typed) {
      const checked = this.rows.findIndex((row) => row.item.checked);
      this.select(keyboard && this.rows.length ? Math.max(0, checked) : options.kind === 'model' ? checked : -1, keyboard);
    }
    if (!options.typed) (this.el.querySelector('input') ?? this.el).focus();
    if (!options.typed && !options.filter) {
      this.el.tabIndex = -1;
      this.el.focus();
    }
  }

  update(groups: Group[], query = ''): void {
    if (!this.options) return;
    this.options.groups = groups;
    const { current: index, keys } = this;
    this.draw(query || (this.el?.querySelector('input')?.value ?? ''));
    if (!query) this.select(Math.min(index, this.rows.length - 1), keys);
  }

  refresh(): void {
    this.options?.refresh?.();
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
    if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof HTMLButtonElement) return false;
    const { item, el } = this.rows[this.current] ?? {};
    if (el && item?.key?.(event, el.getBoundingClientRect())) {
      event.preventDefault();
      return true;
    }
    if (event.key === 'Enter' && !item && this.options?.typed && this.options.kind === 'commands') {
      this.close();
      return false;
    }
    const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    const move = moves[event.key];
    const count = this.rows.length;
    if (move && count) this.select(this.current < 0 ? (move > 0 ? 0 : count - 1) : (this.current + move + count) % count, true);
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
      if (group.title) box.append(h('div', { class: 'menu-title' }, h('span', {}, group.title), group.hint?.()));
      for (const item of items) {
        const index = this.rows.length;
        const el = h(
          'div',
          { class: ['menu-row', item.off && 'off', item.current && 'current', item.quiet && 'quiet'].filter(Boolean).join(' '), role: 'option', title: item.off ?? item.tip, click: () => this.run(index) },
          item.icon && h('span', { class: 'menu-icon' }, icon(item.icon)),
          h('span', { class: 'menu-label' }, item.label),
          item.detail && h('span', { class: 'menu-detail' }, ...this.detail(item.detail)),
          (item.right || item.checked) && h('span', { class: 'menu-right' }, item.checked ? icon('check') : item.right),
        );
        if (item.off) el.setAttribute('aria-disabled', 'true');
        if (item.menu)
          el.addEventListener('contextmenu', (event) => {
            event.preventDefault();
            this.select(index, false);
            item.menu?.(event.clientX, event.clientY);
          });
        el.addEventListener('mousemove', (event) => (event.movementX || event.movementY) && (this.current !== index || this.keys) && this.select(index, false));
        this.rows.push({ item, el });
        box.append(el);
      }
      this.list.append(box);
    }
    if (!this.rows.length) this.list.append(h('div', { class: 'menu-empty' }, this.options?.empty ?? 'Nothing found'));
    this.select(this.rows.length ? 0 : -1, true);
  }

  private detail(text: string): (Node | string)[] {
    const at = this.options?.kind === 'model' ? text.indexOf(' · ') : -1;
    return at < 0 ? [text] : [h('span', { class: 'lead' }, text.slice(0, at)), text.slice(at)];
  }

  private select(index: number, keys: boolean): void {
    this.keys = keys;
    this.list.classList.toggle('keys', keys);
    this.rows[this.current]?.el.classList.remove('selected');
    this.rows[this.current]?.el.removeAttribute('aria-selected');
    this.current = index;
    const row = this.rows[index]?.el;
    row?.classList.add('selected');
    row?.setAttribute('aria-selected', 'true');
    if (keys) row?.scrollIntoView({ block: 'nearest' });
  }

  private run(index: number): void {
    const item = this.rows[index]?.item;
    if (!item?.run || item.off) return;
    if (!item.keepOpen) this.close();
    item.run();
  }
}
