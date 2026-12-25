import { join } from '../chat/attachments.ts';
import { type CliEvent, post } from '../host.ts';
import { byId, h } from '../ui/dom.ts';
import { icon, type IconName } from '../ui/icons.ts';
import { draft, setDraft } from './composer.ts';
import { showNotice } from './notice.ts';
import { render } from './render.ts';
import { nearBottom, scrollDown } from './scroll.ts';
import { deliver, needsBrowser, outgoing } from './send.ts';
import { settle } from './session.ts';
import { queue, type Queued, state } from './state.ts';
import { input, transcript } from './view.ts';

const queued = byId('queue');

export function sendQueued(): void {
  for (const item of queue) {
    if (item.sent) continue;
    if (needsBrowser(item.text)) break;
    item.sent = true;
    post({ kind: 'send', id: item.id, ...outgoing(item) });
  }
  drawQueue();
}

export function runQueue(): void {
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

export function onRead(id: string): void {
  const index = queue.findIndex((m) => m.id === id);
  if (index < 0) return;
  const follow = nearBottom();
  state.between = false;
  const [item] = queue.splice(index, 1);
  transcript.addUser(item!.text, item!.files, id);
  drawQueue();
  render();
  if (follow) scrollDown();
}

export function onTurnStarted(): void {
  state.between = false;
  const next = queue[0];
  if (next?.sent && next.text.startsWith('/')) onRead(next.id);
}

export function giveBack(which: (item: Queued) => boolean): void {
  const items = queue.filter(which);
  if (!items.length) return;
  queue.splice(0, queue.length, ...queue.filter((m) => !items.includes(m)));
  setDraft(join(...items, draft()));
  drawQueue();
}

export function recall(item: Queued, then: () => void): void {
  if (item.recalled) return;
  if (item.sent) {
    item.recalled = then;
    post({ kind: 'cancelQueued', id: item.id });
  } else {
    queue.splice(queue.indexOf(item), 1);
    then();
  }
  drawQueue();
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

function sendNow(item: Queued): void {
  recall(item, () => {
    const next = { id: crypto.randomUUID(), text: item.text, files: item.files, sent: true };
    queue.unshift(next);
    post({ kind: 'send', id: next.id, ...outgoing(next), now: true });
  });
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

function editQueued(item: Queued): void {
  recall(item, () => {
    setDraft(join(item, draft()));
    input.focus();
  });
}

let shownQueue = 0;

export function drawQueue(): void {
  queued.replaceChildren(
    ...queue.map((m, i) => {
      const action = (label: string, name: IconName, run: () => void): HTMLElement => {
        const button = h('button', { class: `ghost ${name}`, label, title: label, click: () => (run(), input.focus()) }, icon(name, 14));
        button.disabled = !!m.recalled;
        return button;
      };
      return h(
        'div',
        { class: i >= shownQueue ? 'queued added-now' : 'queued' },
        h('span', { class: 'queued-text' }, m.text || 'Image'),
        h(
          'div',
          { class: 'queued-side' },
          h('span', { class: 'queued-label' }, 'Queued'),
          h('div', { class: 'queued-actions' }, action('Remove from queue', 'trash', () => recall(m, () => {})), action('Edit', 'pencil', () => editQueued(m)), m.sent && action("Send now. Claude may stop what it's doing.", 'send', () => sendNow(m))),
        ),
      );
    }),
  );
  shownQueue = queue.length;
}
