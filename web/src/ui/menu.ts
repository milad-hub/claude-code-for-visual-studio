import { calm, h } from './dom.ts';
import { icon, type IconName } from './icons.ts';

export interface Item {
  label: string;
  detail?: string | Node;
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
  marked?: boolean;
  mark?: () => void;
}

export interface Group { title?: string; hint?: () => Node; body?: Node; items: Item[]; menu?: (x: number, y: number) => void }

interface Options {
  kind: 'model' | 'commands' | 'files' | 'modes' | 'sessions' | 'attach' | 'styles' | 'changes' | 'consult';
  label: string;
  groups: Group[];
  refresh?: () => void;
  filter?: string;
  empty?: string;
  typed?: boolean;
  tab?: string | Node;
  tools?: Node;
  top?: Node;
  typing?: (query: string) => void;
  back?: () => boolean;
  closed?: () => void;
}

const nameOf = (group: Group, item: Item): string => `${group.title ?? ''}\n${item.label}`;
const textOf = (text: string | Node = ''): string => (typeof text === 'string' ? text : text.textContent ?? '');

const ease = 'cubic-bezier(.165, .84, .44, 1)';
const arrival = 240;
const flipping = 500;
const longAgo = -1e6;

const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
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
  private seen = new Map<string, number>();
  private flips = new Map<string, { on: boolean; at: number }>();
  private growth?: Animation;

  constructor(private readonly place: HTMLElement) {
    document.addEventListener('mousedown', (event) => {
      const target = event.target as Node;
      if (target instanceof Element && target.closest('#dialog-place')) return;
      if (this.el && !this.el.contains(target) && !this.opener?.contains(target) && !(this.options?.typed && target instanceof HTMLTextAreaElement))
        this.close();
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
    if (options.filter && !options.typed) this.el.append(this.filterBox(options, options.filter));
    if (options.top) this.el.append(options.top);
    this.el.append(this.list);
    this.list.addEventListener('mouseleave', () => {
      if (!this.keys) this.select(options.typed && this.rows.length ? 0 : -1, !!options.typed);
    });
    this.el.addEventListener('keydown', (event) => this.key(event));
    this.place.append(this.el);
    this.flips.clear();
    this.meet(options.groups, false);
    this.draw('');
    if (!options.typed) this.takeFocus(this.el, options);
  }

  private filterBox(options: Options, text: string): HTMLElement {
    const input = h('input', { class: 'menu-filter', label: text });
    input.placeholder = text;
    input.addEventListener('input', () => {
      this.search(input.value);
      options.typing?.(input.value);
    });
    if (!options.tab) return input;
    return h(
      'div',
      { class: 'menu-head' },
      h('span', { class: 'menu-tab' }, options.tab),
      h('label', { class: 'menu-search' }, icon('search'), input),
      options.tools,
    );
  }

  private takeFocus(el: HTMLElement, options: Options): void {
    const checked = this.rows.findIndex((row) => row.item.checked);
    if (keyboard && this.rows.length) this.select(Math.max(0, checked), true);
    else this.select(options.kind === 'model' ? checked : -1, keyboard);
    if (!options.filter) el.tabIndex = -1;
    (el.querySelector('input') ?? el).focus();
  }

  update(groups: Group[], query = ''): void {
    if (!this.options) return;
    this.options.groups = groups;
    const { current: index, keys } = this;
    const lively = !query && this.kind !== 'sessions';
    const height = this.list.offsetHeight;
    this.meet(groups, lively);
    this.draw(query || (this.el?.querySelector('input')?.value ?? ''));
    if (lively) this.grow(height);
    if (!query) this.select(Math.min(index, this.rows.length - 1), keys);
  }

  turn(groups: Group[], way: number): void {
    if (!this.options) return;
    this.options.groups = groups;
    const { keys } = this;
    const height = this.list.offsetHeight;
    this.flips.clear();
    this.meet(groups, false);
    this.draw('');
    if (way) this.grow(height);
    if (way && !calm()) this.list.animate([{ opacity: 0, translate: `${way * 28}px` }, { opacity: 1, translate: '0' }], { duration: arrival, easing: ease });
    if (!this.el?.contains(document.activeElement)) this.el?.focus();
    this.list.scrollTop = 0;
    this.select(keys ? Math.max(0, this.rows.findIndex(({ item }) => item.checked)) : -1, keys);
  }

  private meet(groups: Group[], lively: boolean): void {
    const now = performance.now();
    let late = 0;
    const seen = new Map<string, number>();
    for (const group of groups)
      for (const item of group.items) {
        const key = nameOf(group, item);
        seen.set(key, this.seen.get(key) ?? (lively ? now + Math.min(late++, 8) * 22 : longAgo));
      }
    this.seen = seen;
  }

  private arrive(el: HTMLElement, group: Group, item?: Item): void {
    const age = performance.now() - ((item && this.seen.get(nameOf(group, item))) ?? longAgo);
    if (age >= arrival) return;
    el.classList.add('new');
    el.style.animationDelay = `${-age}ms`;
  }

  private flip(knob: Element, name: string): void {
    const on = knob.classList.contains('on');
    const old = this.flips.get(name);
    const at = old && old.on !== on ? performance.now() : (old?.at ?? longAgo);
    this.flips.set(name, { on, at });
    const age = performance.now() - at;
    if (age >= flipping) return;
    knob.classList.add('flipped');
    (knob as HTMLElement).style.setProperty('--age', `${-age}ms`);
  }

  private grow(from: number): void {
    this.growth?.cancel();
    const to = this.list.offsetHeight;
    if (!from || from === to || calm()) return;
    const still = { overflowY: 'hidden' };
    this.growth = this.list.animate([{ height: `${from}px`, ...still }, { height: `${to}px`, ...still }], { duration: arrival, easing: ease });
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
    if (event.key === 'Enter' && !item && this.typed && this.kind === 'commands') {
      this.close();
      return false;
    }
    if (!this.act(event.key)) return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  }

  private act(key: string): boolean {
    const move = moves[key];
    if (move && this.rows.length) this.step(move);
    else if (key === 'Enter' || (key === 'Tab' && this.typed)) this.run(this.current);
    else if (key === 'Escape') {
      if (!this.options?.back?.()) this.close();
    }
    else return false;
    return true;
  }

  private step(move: number): void {
    const from = this.current < 0 && move < 0 ? 0 : this.current;
    this.select((from + move + this.rows.length) % this.rows.length, true);
  }

  private draw(query: string): void {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    this.rows = [];
    this.list.replaceChildren();
    for (const group of this.options?.groups ?? []) {
      const items = group.items.filter((item) => words.every((word) => `${item.label} ${textOf(item.detail)}`.toLowerCase().includes(word)));
      if (!items.length && !group.body) continue;
      const box = h('div', { class: 'menu-group', role: 'group' });
      if (group.title) {
        const title = this.title(group, group.title);
        this.arrive(title, group, group.items[0]);
        box.append(title);
      }
      if (group.body) box.append(group.body);
      for (const item of items) {
        const row = this.addRow(item);
        this.arrive(row, group, item);
        const knob = row.querySelector('.switch');
        if (knob) this.flip(knob, nameOf(group, item));
        box.append(row);
      }
      this.list.append(box);
    }
    if (!this.list.childElementCount) this.list.append(h('div', { class: 'menu-empty' }, this.options?.empty ?? 'Nothing found'));
    this.select(this.rows.length ? 0 : -1, true);
  }

  private title({ hint, menu }: Group, text: string): HTMLElement {
    if (!menu) return h('div', { class: 'menu-title' }, h('span', {}, text), hint?.());
    const open = (event: MouseEvent): void => {
      event.preventDefault();
      const { left, bottom } = el.getBoundingClientRect();
      menu(event.clientX || left + 40, event.clientY || bottom);
    };
    const el = h('button', { class: 'menu-title', title: 'Rename or delete this group', click: open }, h('span', {}, text), hint?.());
    el.addEventListener('contextmenu', open);
    return el;
  }

  private addRow(item: Item): HTMLElement {
    const index = this.rows.length;
    const { off, current, marked, quiet, run } = item;
    const look = ['menu-row', off && 'off', current && 'current', marked && 'marked', quiet && 'quiet', !run && 'still'].filter(Boolean).join(' ');
    const el = h(
      'div',
      { class: look, role: 'option', title: item.off ?? item.tip, click: (event) => (event.ctrlKey && item.mark ? item.mark() : this.run(index)) },
      item.icon && h('span', { class: 'menu-icon' }, icon(item.icon)),
      h('span', { class: 'menu-label' }, item.label),
      item.detail && h('span', { class: 'menu-detail' }, ...this.detail(item.detail)),
      (item.right || item.checked) && h('span', { class: 'menu-right' }, item.checked ? icon('check') : item.right),
    );
    if (item.off) el.setAttribute('aria-disabled', 'true');
    if (item.mark) el.setAttribute('aria-checked', `${!!item.marked}`);
    if (item.menu)
      el.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        this.select(index, false);
        item.menu?.(event.clientX, event.clientY);
      });
    el.addEventListener('mousemove', (event) => {
      const moved = event.movementX || event.movementY;
      if (item.run && moved && (this.current !== index || this.keys)) this.select(index, false);
    });
    this.rows.push({ item, el });
    return el;
  }

  private detail(text: string | Node): (Node | string)[] {
    if (typeof text !== 'string') return [text];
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
