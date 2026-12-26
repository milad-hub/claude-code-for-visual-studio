import { byId, h, type Child } from './dom.ts';
import { icon } from './icons.ts';

export interface Dialog {
  name: string;
  title: string;
  action?: HTMLElement;
  back?: () => void;
  mark?: () => HTMLElement;
  filter?: string;
  top?: HTMLElement;
  draw: (query: string) => Child[];
}

const place = byId('dialog-place');
let open: (Dialog & { body: HTMLElement; query: string; opener: Element | null }) | null = null;

export const dialogName = (): string | null => open?.name ?? null;

export function showDialog(dialog: Dialog): void {
  const opener = open?.opener ?? document.activeElement;
  closeDialog(false);
  const body = h('div', { class: 'dialog-body' });
  const close = h('button', { class: 'ghost dialog-close', label: 'Close', click: () => closeDialog() }, icon('close'));
  const card = h(
    'section',
    { class: 'dialog', role: 'dialog', label: dialog.title },
    h(
      'div',
      { class: 'dialog-head' },
      dialog.back && h('button', { class: 'ghost dialog-back', label: 'Back', click: dialog.back }, icon('right')),
      dialog.mark && h('span', { class: 'dialog-mark' }),
      h('h2', {}, dialog.title),
      dialog.action ?? null,
      close,
    ),
  );
  card.setAttribute('aria-modal', 'true');
  open = { ...dialog, body, query: '', opener };
  if (dialog.top) card.append(dialog.top);
  if (dialog.filter) {
    const search = h('input', { class: 'dialog-filter', label: dialog.filter });
    search.placeholder = dialog.filter;
    search.addEventListener('input', () => {
      if (!open) return;
      open.query = search.value.trim().toLowerCase();
      redrawDialog(open.name, true);
    });
    card.append(h('div', { class: 'dialog-search' }, icon('search'), search));
  }
  card.append(body);
  card.addEventListener('keydown', trap);
  place.replaceChildren(h('div', { class: 'dialog-shade', click: () => closeDialog() }), card);
  place.hidden = false;
  for (const el of background()) el.inert = true;
  redrawDialog(dialog.name);
  (
    card.querySelector<HTMLElement>('.dialog-filter') ??
    body.querySelector<HTMLElement>('[data-first]') ??
    body.querySelector<HTMLElement>('button:not(:disabled), a, input, select, textarea') ??
    close
  ).focus();
}

export function redrawDialog(name: string, top = false): void {
  if (!open || open.name !== name) return;
  const scroll = top ? 0 : open.body.scrollTop;
  const focused = open.body.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  open.body.replaceChildren(...open.draw(open.query).filter((c): c is Node | string => c !== null && c !== undefined && c !== false));
  open.body.scrollTop = scroll;
  if (open.mark) place.querySelector('.dialog-mark')?.replaceChildren(open.mark());
  if (!focused) return;
  const key = CSS.escape(focused.dataset.key ?? '');
  const again = focused.isConnected ? focused : open.body.querySelector<HTMLElement>(`[data-key="${key}"]`);
  if (again && !(again as HTMLButtonElement).disabled) again.focus();
  else place.querySelector<HTMLElement>('.dialog-filter, .dialog-close')?.focus();
}

export function closeDialog(restore = true): void {
  if (!open) return;
  const { opener } = open;
  open = null;
  place.hidden = true;
  place.replaceChildren();
  for (const el of background()) el.inert = false;
  if (restore && opener instanceof HTMLElement && opener.isConnected) opener.focus();
}

const background = (): HTMLElement[] =>
  [...document.body.children].filter((el): el is HTMLElement => el instanceof HTMLElement && el !== place && el.tagName !== 'SCRIPT');

function trap(event: KeyboardEvent): void {
  if (event.repeat && (event.key === 'Enter' || event.key === ' ') && !(event.target as HTMLElement).matches('input, textarea')) {
    event.preventDefault();
    return;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeDialog();
    return;
  }
  if (event.key !== 'Tab') return;
  const all = [...place.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, textarea, a[href], [tabindex="0"]')].filter(
    (el) => el.getClientRects().length,
  );
  const first = all[0];
  const last = all.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first?.focus();
  }
}

export const matches = (query: string, ...texts: (string | undefined)[]): boolean => !query || texts.some((t) => t?.toLowerCase().includes(query));

export function row(key: string, label: Child, detail?: Child, right?: Child, run?: () => void): HTMLElement {
  const content: Child[] = [
    h('span', { class: 'dialog-text' }, h('span', { class: 'dialog-label' }, label), detail ? h('span', { class: 'dialog-detail' }, detail) : null),
    right ?? null,
  ];
  const el = run ? h('button', { class: 'dialog-row', click: run }, ...content) : h('div', { class: 'dialog-row' }, ...content);
  el.dataset.key = key;
  return el;
}

export const section = (title: Child, ...children: Child[]): HTMLElement => h('div', { class: 'dialog-section' }, h('h3', {}, title), ...children);

export const note = (text: Child, kind = ''): HTMLElement => h('div', { class: `dialog-note ${kind}` }, text);

export function link(text: string, run: () => void): HTMLElement {
  return h('button', { class: 'dialog-link', click: run }, text);
}

export function toggle(key: string, on: boolean, label: string, change: () => void, busy = false): HTMLElement {
  const el = h('button', { class: `switch${on ? ' on' : ''}`, label, click: change });
  el.setAttribute('role', 'switch');
  el.setAttribute('aria-checked', String(on));
  el.disabled = busy;
  el.dataset.key = key;
  return el;
}
