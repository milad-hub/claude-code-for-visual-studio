import { add, type Attachment, isPicture, maxEmbedded, type Message, token, used } from '../chat/attachments.ts';
import { picture } from '../chat/transcript.ts';
import { post } from '../host.ts';
import { byId, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { type Item } from '../ui/menu.ts';
import { commandGroups, commandPanels } from './commands.ts';
import { setMode } from './models.ts';
import { showNotice } from './notice.ts';
import { render } from './render.ts';
import { interrupt, submit } from './send.ts';
import { attached, modes, preferences, state } from './state.ts';
import { cards, input, menu, send } from './view.ts';

const imageTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const maxImage = 5 * 1024 * 1024;
const chips = byId('chips');
export const draft = (): Message => ({ text: input.value, files: used(input.value, attached) });

export function setDraft({ text, files }: Message): void {
  input.value = text;
  attached.splice(0, attached.length, ...files);
  render();
}

export function typed(): void {
  const before = input.value.slice(0, input.selectionStart);
  const mention = /(?:^|\s)@([^\s]*)$/.exec(before);
  const command = /^\/(\S*)$/.exec(input.value);
  if (mention) {
    if (menu.kind !== 'files') menu.open({ kind: 'files', label: 'Files', groups: [], typed: true, empty: 'Searching…' });
    post({ kind: 'files', query: mention[1]! });
  } else if (command) {
    if (menu.kind !== 'commands') menu.open({ kind: 'commands', label: 'Commands', groups: commandGroups(), typed: true });
    menu.search(command[1]!);
  } else if (menu.kind === 'files' || menu.kind === 'commands') menu.close();
}

export function onFiles(query: string, items: string[]): void {
  const before = input.value.slice(0, input.selectionStart);
  if (menu.kind !== 'files' || !before.endsWith(`@${query}`)) return;
  const pick = (path: string): void => {
    const start = input.selectionStart - query.length;
    input.setRangeText(/\s/.test(path) ? `"${path}" ` : `${path} `, start, input.selectionStart, 'end');
    input.focus();
  };
  menu.update([{ items: items.map((path): Item => ({ label: path.split('/').pop()!, detail: path, run: () => pick(path) })) }], ' ');
}

export function insert(text: string): void {
  if (!text) return;
  const before = input.value.slice(0, input.selectionStart);
  input.setRangeText(before && !/\s$/.test(before) ? ` ${text}` : text, input.selectionStart, input.selectionEnd, 'end');
  input.focus();
}

export function attach(files: Attachment[]): void {
  insert(files.map((file) => `${token(add(attached, file))} `).join(''));
  render();
}

function selectLink(back: boolean): void {
  const at = input.selectionStart;
  if (at !== input.selectionEnd) return;
  for (const file of attached) {
    const link = token(file.name);
    const from = input.value.lastIndexOf(link, back ? at - 1 : at);
    const to = from + link.length;
    if (from >= 0 && (back ? from < at && at <= to : from <= at && at < to)) return input.setSelectionRange(from, to);
  }
}

async function addImages(files: Iterable<File>): Promise<void> {
  const pictures: Attachment[] = [];
  for (const file of files) {
    if (!imageTypes.has(file.type)) continue;
    if (draft().files.length + pictures.length >= maxEmbedded) {
      showNotice(`A message can have up to ${maxEmbedded} pictures.`);
      break;
    }
    if (file.size > maxImage) {
      showNotice('Images can be up to 5 MB.');
      continue;
    }
    const url = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    pictures.push({ name: file.name || 'image.png', mediaType: file.type, data: url.slice(url.indexOf(',') + 1) });
  }
  attach(pictures);
}

let shownChips: Attachment[] = [];

export function drawChips(): void {
  const { files } = draft();
  if (files.length === shownChips.length && files.every((file, i) => file === shownChips[i])) return;
  const remove = (file: Attachment): void => {
    setDraft({ text: input.value.replaceAll(`${token(file.name)} `, '').replaceAll(token(file.name), ''), files: attached.filter((other) => other !== file) });
    input.focus();
  };
  chips.hidden = !files.length;
  chips.replaceChildren(
    ...files.map((file) => h('span', { class: shownChips.includes(file) ? 'chip' : 'chip added-now' }, isPicture(file) ? picture(file) : icon('file', 14), h('span', { class: 'chip-name' }, file.name), h('button', { class: 'ghost', label: `Remove ${file.name}`, click: () => remove(file) }, icon('close', 12)))),
  );
  shownChips = files;
}

export const suggestion = (): string => (preferences.suggestions === false || state.busy || state.away || !state.ready || input.value || cards.firstChild ? '' : state.suggestion);
const tint = byId('tint');

export function drawTint(): void {
  tint.hidden = !/^\/btw(?:\s|$)/.test(input.value) || input.scrollTop > 4;
  if (tint.hidden) return;
  const { paddingLeft, paddingTop } = getComputedStyle(input);
  tint.style.left = `${input.offsetLeft + parseFloat(paddingLeft)}px`;
  tint.style.top = `${input.offsetTop + parseFloat(paddingTop) - input.scrollTop}px`;
}

function onKey(event: KeyboardEvent): void {
  if (event.isComposing) return;
  const exact = event.key === 'Enter' && menu.untouched && !!commandPanels[/^\/([\w-]+)$/.exec(input.value.trim())?.[1] ?? ''];
  if (event.key === 'Backspace' || event.key === 'Delete') selectLink(event.key === 'Backspace');
  if (exact) menu.close();
  else if (menu.typed && menu.key(event)) return;
  if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    if (!event.repeat) submit();
  } else if (event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.altKey && suggestion()) {
    event.preventDefault();
    insert(state.suggestion.replace(/\s+/g, ' '));
    render();
  } else if (event.key === 'Tab' && event.shiftKey && !cards.firstChild) {
    event.preventDefault();
    setMode(modes[(modes.findIndex((m) => m.value === state.mode) + 1) % modes.length]!.value);
  } else if (event.key === 'ArrowUp' && !input.value && cards.firstChild) {
    event.preventDefault();
    cards.querySelector<HTMLElement>('.card')!.focus();
  } else if (event.key === 'Escape' && state.busy) interrupt();
}

function onPaste(event: ClipboardEvent): void {
  const files = [...(event.clipboardData?.files ?? [])].filter((f) => imageTypes.has(f.type));
  if (!files.length) return;
  event.preventDefault();
  void addImages(files);
}

export function startComposer(): void {
  input.addEventListener('scroll', drawTint);
  send.addEventListener('click', () => (state.busy && !input.value.trim() ? interrupt() : submit()));
  input.addEventListener('input', () => {
    typed();
    render();
  });
  input.addEventListener('keydown', onKey);
  input.addEventListener('focus', () => menu.kind && !menu.typed && menu.close());
  input.addEventListener('paste', onPaste);
  document.addEventListener('dragover', (event) => event.preventDefault());
  document.addEventListener('drop', (event) => {
    event.preventDefault();
    if (state.ready) void addImages(event.dataTransfer?.files ?? []);
  });
}
