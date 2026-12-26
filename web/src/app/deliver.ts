import { join, type Message } from '../chat/attachments.ts';
import { type CliEvent, post } from '../host.ts';
import { backgroundTasks } from '../panels/tasks.ts';
import { draft } from './draft.ts';
import { showNotice } from './notice.ts';
import { drawQueue, giveBack, needsBrowser, outgoing } from './queue.ts';
import { render, setDraft } from './render.ts';
import { scrollDown } from './scroll.ts';
import { queue, state } from './state.ts';
import { settle, start } from './turn.ts';
import { aside, transcript } from './view.ts';

export function hand(message: Message): void {
  if (state.busy || state.restoring) {
    queue.push({ id: crypto.randomUUID(), ...message, sent: false });
    if (state.restoring) drawQueue();
    else sendQueued();
  } else deliver(message);
}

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

function sendQueued(): void {
  for (const item of queue) {
    if (item.sent) continue;
    if (needsBrowser(item.text)) break;
    item.sent = true;
    post({ kind: 'send', id: item.id, ...outgoing(item) });
  }
  drawQueue();
}

export function runQueue(): void {
  if (state.restoring) return;
  state.between = queue.some((m) => m.sent);
  if (state.between) {
    state.busy = true;
    state.since = Date.now();
    return;
  }
  state.stopping = state.askedStop = false;
  while (!state.busy && queue.length) {
    const { text, files } = queue.shift()!;
    deliver({ text, files });
  }
  sendQueued();
}

export function onRecalled(data: CliEvent): void {
  const item = queue.find((m) => m.id === data.message_uuid);
  const then = item?.recalled;
  if (!item || !then) return;
  delete item.recalled;
  if (data.cancelled) {
    queue.splice(queue.indexOf(item), 1);
    then();
    if (state.between && !queue.some((m) => m.sent)) rest();
  }
  drawQueue();
}

export function onNotSent(id: string, reason: string): void {
  const prompt = transcript.rewindable.find((p) => p.id === id);
  if (prompt) {
    transcript.cut(prompt);
    setDraft(join(prompt, draft()));
    if (transcript.empty) state.title = '';
    settle();
  } else {
    giveBack((m) => m.id === id);
    if (state.between && !queue.some((m) => m.sent)) rest();
  }
  render();
  showNotice(reason);
}

export function rest(): void {
  settle();
  runQueue();
}

export function onInterrupted(data: CliEvent): void {
  state.askedStop = false;
  giveBack((m) => !m.sent || !Array.isArray(data.cancelled) || data.cancelled.includes(m.id));
  if (state.between && !queue.length) rest();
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
