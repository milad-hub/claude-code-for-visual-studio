import { type CliEvent, type Command, post } from '../host.ts';
import { type Dialog, dialogName, note, redrawDialog, showDialog } from '../ui/dialog.ts';
import { type Child, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';

export const info = {
  alive: (): boolean => false,
  browser: (): boolean => false,
  browserDefault: (_on?: boolean): boolean => false,
  styled: (_name: string): void => {},
  stylesFolder: (): string => '',
  account: null as CliEvent | null,
  usage: null as CliEvent | null,
  draft: (_text: string): void => {},
};

export const replies = new Map<string, CliEvent>();
export const doneTexts = new Map<number, string>();
let requests = 0;
export const dialogState = { problem: '', message: '', request: 0, confirming: '' };

export const redrawPanels = (): void => {
  const name = dialogName();
  if (name) redrawDialog(name);
};

export const https = (url: unknown): void => {
  if (typeof url === 'string' && url.startsWith('https://')) post({ kind: 'openLink', url });
};

export function button(text: string, run: () => void, style = 'dialog-button', disabled = false, key = ''): HTMLElement {
  const el = h('button', { class: style, click: run }, text);
  el.disabled = disabled;
  if (key) el.dataset.key = key;
  return el;
}

export function ask(name: string, fresh = true): void {
  if (fresh) replies.delete(name);
  if (info.alive()) post({ kind: 'panel', name });
  else replies.set(name, { error: 'Start a session first.' });
}

export function loaded(name: string): CliEvent | null {
  const data = replies.get(name);
  return data && !data.error ? data : null;
}

export function waiting(name: string): Child[] {
  const error = replies.get(name)?.error;
  return [note(error ? `Could not load this. ${error}` : 'Loading…', error ? 'bad' : 'quiet')];
}

type Unsent<T> = T extends { request: number } ? Omit<T, 'request'> : never;

export function save(command: Unsent<Command>): number {
  dialogState.problem = '';
  dialogState.message = '';
  requests += 1;
  post({ ...command, request: requests } as Command);
  return requests;
}

export function select(key: string, label: string, value: string, options: [string, string][], change?: (value: string) => void): HTMLSelectElement {
  const el = h('select', { class: 'dialog-select', label }, ...options.map(([id, text]) => {
    const option = h('option', {}, text);
    option.value = id;
    return option;
  }));
  el.value = value;
  el.dataset.key = key;
  if (change) el.addEventListener('change', () => change(el.value));
  return el;
}

export function field(key: string, placeholder: string, lines = 1): HTMLInputElement | HTMLTextAreaElement {
  const el = lines > 1 ? h('textarea', { class: 'dialog-input' }) : h('input', { class: 'dialog-input' });
  if (el instanceof HTMLTextAreaElement) el.rows = lines;
  el.placeholder = placeholder;
  el.spellcheck = false;
  el.dataset.key = key;
  return el;
}

export const labelled = (text: string, el: HTMLElement, hint = ''): HTMLElement =>
  h('label', { class: 'dialog-field' }, h('span', {}, text), el, hint ? h('span', { class: 'dialog-detail' }, hint) : null);
export const headButton = (text: string, run: () => void): HTMLElement => h('button', { class: 'dialog-add', click: run }, icon('plus', 16), text);

export const places: [string, string][] = [
  ['localSettings', 'This project, only you'],
  ['projectSettings', 'This project, shared'],
  ['userSettings', 'All your projects'],
];

export const formButtons = (text: string, send: () => void, back: () => void): HTMLElement =>
  h(
    'div',
    { class: 'dialog-buttons dialog-form-end' },
    button(dialogState.request ? 'Saving…' : text, send, 'dialog-button primary', dialogState.request > 0, 'send'),
    button('Cancel', back),
  );

export function show(dialog: Dialog): void {
  dialogState.request = 0;
  dialogState.confirming = '';
  dialogState.problem = '';
  dialogState.message = '';
  showDialog({
    ...dialog,
    draw: (query) => [
      dialogState.problem ? note(dialogState.problem, 'bad') : null,
      dialogState.message ? note(dialogState.message, 'quiet') : null,
      ...dialog.draw(query),
    ],
  });
}

export const scopes: Record<string, string> = {
  user: 'User',
  project: 'Project',
  local: 'Local',
  claudeai: 'claude.ai',
  'claude.ai': 'claude.ai',
  plugin: 'Plugin',
  sdk: 'This extension',
  dynamic: 'Dynamic',
  enterprise: 'Managed',
  managed: 'Managed',
};
export const first = (el: HTMLElement): HTMLElement => ((el.dataset.first = ''), el);
