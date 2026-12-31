export type Child = Node | string | null | undefined | false;

interface Props {
  class?: string;
  title?: string;
  label?: string;
  role?: string;
  click?: (event: MouseEvent) => void;
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props.class) el.className = props.class;
  if (props.title) el.dataset.tip = props.title;
  if (props.label) el.setAttribute('aria-label', props.label);
  if (props.role) el.setAttribute('role', props.role);
  if (props.click) (el as HTMLElement).addEventListener('click', props.click);
  if (tag === 'button') (el as HTMLButtonElement).type = 'button';
  el.append(...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false));
  return el;
}

export function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

const hidden = /\r(?!\n|$)|(?![\r\n\t])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu;
const seen = String.raw`(?!\p{ASCII})(?:\p{L}|\p{M}|\p{Extended_Pictographic}|\p{Emoji_Modifier})`;
const joiner = new RegExp(String.raw`(?<=${seen})[\u200c\u200d](?=${seen})|(?<=\p{Extended_Pictographic})\ufe0f|(?<=[\d#*])\ufe0f(?=\u20e3)`, 'gu');
const written = (sign: string): string => `⟨U+${sign.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}⟩`;

export function visible(text: string): string {
  const joiners = new Set(Array.from(text.matchAll(joiner), ({ index }) => index));
  return text.replace(hidden, (sign, at: number) => (joiners.has(at) ? sign : written(sign)));
}

export function reveal(el: HTMLElement): void {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const text = visible(node.data);
    if (text !== node.data) node.data = text;
  }
}

export const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function spanText(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes}m ${seconds % 60}s` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function tokensText(count: number): string {
  if (count < 1000) return String(count);
  return count < 999_950 ? `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k` : `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}

export const timeText = (time: number): string => new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const momentText = (time: number): string =>
  new Date(time).toLocaleString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
