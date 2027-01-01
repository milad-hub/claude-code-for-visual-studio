import { add, type Attachment, gitText, isLong, maxEmbedded, pastedText, token } from '../chat/attachments.ts';
import { focusCard } from '../chat/cards.ts';
import { pastOf, PastPrompts } from '../chat/past.ts';
import { type GitItem, post } from '../host.ts';
import { type Group, type Item } from '../ui/menu.ts';
import { sends } from '../ui/send-key.ts';
import { commandGroups, updateCommands } from './commands.ts';
import { interrupt } from './deliver.ts';
import { draft, drawTint, insert, suggestion } from './draft.ts';
import { setMode } from './models.ts';
import { showNotice } from './notice.ts';
import { render, setDraft } from './render.ts';
import { submit } from './send.ts';
import { commandPanels } from './slash.ts';
import { attached, modes, preferences, state } from './state.ts';
import { cards, input, menu, send, transcript } from './view.ts';

const imageTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const maxImage = 5 * 1024 * 1024;
const firstGitItems = 5;
let found: { query: string; files: string[] } = { query: '', files: [] };
let gitItems: GitItem[] = [];
const past = new PastPrompts();

export function typed(): void {
  const before = input.value.slice(0, input.selectionStart);
  const mention = /(?:^|\s)@([^\s]*)$/.exec(before);
  const command = /^\/(\S*)$/.exec(input.value);
  if (mention) {
    if (menu.kind !== 'files') {
      menu.open({ kind: 'files', label: 'Files', groups: [], typed: true, empty: 'Searching…' });
      gitItems = [];
      post({ kind: 'gitItems' });
    }
    post({ kind: 'files', query: mention[1]! });
  } else if (command) {
    if (menu.kind !== 'commands') menu.open({ kind: 'commands', label: 'Commands', groups: commandGroups(), refresh: updateCommands, typed: true });
    menu.search(command[1]!);
  } else if (menu.kind === 'files' || menu.kind === 'commands') menu.close();
}

export function onFiles(query: string, files: string[]): void {
  if (menu.kind !== 'files' || !isMentioned(query)) return;
  found = { query, files };
  drawMentions();
}

export function onGitItems(items: GitItem[]): void {
  gitItems = items;
  if (menu.kind === 'files' && isMentioned(found.query)) drawMentions();
}

const isMentioned = (query: string): boolean => input.value.slice(0, input.selectionStart).endsWith(`@${query}`);

function drawMentions(): void {
  const { query, files } = found;
  const pick = (text: string): void => {
    input.setRangeText(`${text} `, input.selectionStart - query.length - 1, input.selectionStart, 'end');
    input.focus();
    render();
  };
  const paths = files.map((path): Item => ({ label: path.split('/').pop()!, detail: path, run: () => pick(/\s/.test(path) ? `@"${path}"` : `@${path}`) }));
  const matching = gitItems.filter(({ name, detail }) => `${name} ${detail}`.toLowerCase().includes(query.toLowerCase()));
  const git = matching.map((item): Item => ({ label: item.name, detail: item.detail, run: () => pick(token(add(attached, gitText(item)))) }));
  const groups: Group[] = [{ title: 'Files', items: paths }];
  if (query) groups.push({ title: 'Git', items: git });
  else groups.unshift({ title: 'Git', items: git.slice(0, firstGitItems) });
  menu.update(groups, ' ');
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

function useSuggestion(): void {
  insert(state.suggestion.replace(/\s+/g, ' '));
  render();
}

function nextMode(): void {
  const at = modes.findIndex((mode) => mode.value === state.mode);
  setMode(modes[(at + 1) % modes.length]!.value);
}

function actionOf(event: KeyboardEvent): (() => void) | undefined {
  if (sends(event)) return event.repeat ? () => {} : submit;
  const { key, shiftKey, ctrlKey, altKey } = event;
  const plain = !shiftKey && !ctrlKey && !altKey;
  if (key === 'Tab' && plain && suggestion()) return useSuggestion;
  if (key === 'Tab' && shiftKey && !cards.firstChild) return nextMode;
  return plain && /^Arrow(?:Up|Down)$/.test(key) ? arrow(key === 'ArrowUp') : undefined;
}

function arrow(up: boolean): (() => void) | undefined {
  const card = cards.querySelector<HTMLElement>('.card');
  if (!card) return pastPrompt(up);
  return up && !input.value ? () => focusCard(card) : undefined;
}

function pastPrompt(back: boolean): (() => void) | undefined {
  if (input.selectionStart !== input.selectionEnd) return undefined;
  const found = past.step(back, draft(), input.selectionStart, () => [...transcript.said, ...pastOf(state.folder ?? '')]);
  if (!found) return undefined;
  return () => {
    setDraft(found);
    const cursor = back ? 0 : input.value.length;
    input.setSelectionRange(cursor, cursor);
    if (found.reread?.length) post({ kind: 'readFiles', paths: found.reread });
  };
}

const isPanelCommand = (): boolean => !!commandPanels[/^\/([\w-]+)$/.exec(input.value.trim())?.[1] ?? ''];

function onKey(event: KeyboardEvent): void {
  if (event.isComposing) return;
  if (event.key === 'Backspace' || event.key === 'Delete') selectLink(event.key === 'Backspace');
  if (sends(event) && menu.untouched && isPanelCommand()) menu.close();
  else if (menu.typed && menu.key(event)) return;
  const act = actionOf(event);
  if (act) {
    event.preventDefault();
    act();
  } else if (event.key === 'Escape' && state.busy && preferences.escStops !== false) interrupt();
}

function onPaste(event: ClipboardEvent): void {
  const files = [...(event.clipboardData?.files ?? [])].filter((f) => imageTypes.has(f.type));
  if (files.length) {
    event.preventDefault();
    void addImages(files);
    return;
  }
  const text = event.clipboardData?.getData('text/plain').replace(/\r\n?/g, '\n') ?? '';
  if (input.value.startsWith('/') || !isLong(text)) return;
  event.preventDefault();
  attach([pastedText(text)]);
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
