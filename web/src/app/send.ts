import { sideQuestion } from '../chat/aside.ts';
import { add, type Attachment, inert, join, type Message, ranged, shares, toCli, token, used } from '../chat/attachments.ts';
import { type HostMessage, post } from '../host.ts';
import { backgroundTasks } from '../panels/tasks.ts';
import { commandPanels } from './commands.ts';
import { draft, insert, setDraft } from './composer.ts';
import { showNotice } from './notice.ts';
import { giveBack, rest, sendQueued } from './queue.ts';
import { render } from './render.ts';
import { leftRewind } from './rewind.ts';
import { scrollDown } from './scroll.ts';
import { leave, newSession, start } from './session.ts';
import { attached, preferences, queue, state } from './state.ts';
import { aside, input, transcript } from './view.ts';

const asked: Extract<HostMessage, { kind: 'code' | 'errors' | 'crash' }>[] = [];
const askText = { explain: 'Explain this code:', fix: 'Find and fix the problem in this code:' };

export function submit(): void {
  const text = input.value.trim();
  if (!text || !state.ready) return;
  if (text === '/clear') {
    input.value = '';
    leave(newSession);
    return;
  }
  const shown = commandPanels[/^\/([\w-]+)$/.exec(text)?.[1] ?? ''];
  if (shown) {
    input.value = '';
    shown();
    return;
  }
  const side = sideQuestion.exec(text);
  if (side) {
    if (state.away) return showNotice('Continue the session here first.');
    if (used(text, attached).length) return showNotice('A side question cannot use attached files. Remove them, or send a normal message.');
    setDraft({ text: '', files: [] });
    if (side[1]) aside.ask(side[1]);
    else aside.open();
    return;
  }
  if (!leftRewind()) return;
  const message = { text, files: used(text, attached) };
  setDraft({ text: '', files: [] });
  hand(message);
}

export function takeAsked(): void {
  if (!state.ready || state.restoring) return;
  for (const message of asked.splice(0)) {
    if (state.away) showNotice('Continue the session here first.');
    else if (message.kind === 'crash') {
      if (!leftRewind()) continue;
      const own: Attachment[] = [];
      hand({ text: crashText(message, own), files: own });
    } else if (message.action === 'add') {
      insert(`${askedText(message, attached)}${message.kind === 'errors' && message.items.length > 1 ? '\n' : ' '}`);
      render();
    } else if (leftRewind()) {
      const own: Attachment[] = [];
      const text = askedText(message, own);
      hand({ text: message.kind === 'code' ? `${askText[message.action]} ${text}` : message.items.length > 1 ? `Fix these errors:\n${text}` : `Fix this error: ${text}`, files: own });
    }
  }
}

function crashText({ exception, file, stack, more }: Extract<HostMessage, { kind: 'crash' }>, files: Attachment[]): string {
  const place = file ? ` at ${token(add(files, ranged(file)))}` : '';
  const calls = stack.length ? `\n\nCall stack, newest first:\n${stack.map(inert).join('\n')}${more ? '\nOlder calls were left out.' : ''}` : '';
  return `Why did my program stop with ${exception ? inert(exception) : 'an exception'}${place}?${calls}`;
}

export function onAsked(message: (typeof asked)[number]): void {
  asked.push(message);
  takeAsked();
}

function askedText(message: Exclude<(typeof asked)[number], { kind: 'crash' }>, files: Attachment[]): string {
  const link = (file: Attachment): string => token(add(files, ranged(file)));
  if (message.kind === 'code') return message.files.map(link).join(' ');
  const lines = message.items.map(({ text, file, missing }) => `${inert(text)}${file ? ` ${link(file)}` : missing ? ` (${inert(missing)} is missing)` : ''}`);
  if (message.more) lines.push(`${message.more} more selected rows were left out.`);
  return lines.join('\n');
}

function hand(message: Message): void {
  if (state.busy) {
    queue.push({ id: crypto.randomUUID(), ...message, sent: false });
    sendQueued();
  } else deliver(message);
}

export const needsBrowser = (text: string): boolean => !state.browser && /(?:^|\s)@browser(?=\s|$)/.test(text);
export const outgoing = (message: Message): ReturnType<typeof toCli> & { share?: boolean } => ({ ...toCli(message, state.folder ?? ''), ...(preferences.share !== false && shares(state.active, message) ? { share: true } : {}) });

export function deliver(message: Message): void {
  const browse = needsBrowser(message.text);
  if (browse && backgroundTasks().length) {
    setDraft(join(message, draft()));
    showNotice('Claude in Chrome needs a restart of the CLI. Send this again when the running tasks finish.');
    return;
  }
  state.browser ||= browse;
  if (!state.alive || browse) start(state.sessionId || undefined);
  const id = crypto.randomUUID();
  transcript.addUser(message.text, message.files, id);
  if (!state.title) state.title = message.text.split('\n')[0]!.slice(0, 80) || 'Image';
  post({ kind: 'send', id, ...outgoing(message) });
  state.busy = true;
  state.suggestion = transcript.lastFailure = '';
  state.stopping = state.askedStop = state.between = false;
  state.since = Date.now();
  render();
  scrollDown();
}

export function interrupt(): void {
  if (state.stopping && state.between) {
    giveBack(() => true);
    rest();
    return render();
  }
  state.stopping = state.askedStop = true;
  aside.stop();
  post({ kind: 'interrupt' });
}
