import { join, type Message, shares, toCli } from '../chat/attachments.ts';
import { choiceFor, readWish, sentText } from '../chat/consult.ts';
import { type ConsultWish, post } from '../host.ts';
import { byId, h } from '../ui/dom.ts';
import { icon, type IconName } from '../ui/icons.ts';
import { draft } from './draft.ts';
import { render, setDraft } from './render.ts';
import { nearBottom, scrollDown } from './scroll.ts';
import { preferences, queue, type Queued, state } from './state.ts';
import { input, transcript } from './view.ts';

const queued = byId('queue');
export const needsBrowser = (text: string): boolean => !state.browser && /(?:^|\s)@browser(?=\s|$)/.test(text);
type Outgoing = ReturnType<typeof toCli> & { share?: boolean; consult?: ConsultWish };

export function outgoing(typed: Message): Outgoing {
  const wish = preferences.consult?.on ? readWish(typed.text) : null;
  const message = wish ? { ...typed, text: sentText(wish.text) } : typed;
  return {
    ...toCli(message, state.folder ?? ''),
    ...(preferences.share !== false && shares(state.active, message) ? { share: true } : {}),
    ...(wish && { consult: { action: wish.action, ...choiceFor(preferences.consult, wish.action) } }),
  };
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

function sendNow(item: Queued): void {
  recall(item, () => {
    const next = { id: crypto.randomUUID(), text: item.text, files: item.files, sent: true };
    queue.unshift(next);
    post({ kind: 'send', id: next.id, ...outgoing(next), now: true });
  });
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
          h(
            'div',
            { class: 'queued-actions' },
            action('Remove from queue', 'trash', () => recall(m, () => {})),
            action('Edit', 'pencil', () => editQueued(m)),
            m.sent && action("Send now. Claude may stop what it's doing.", 'send', () => sendNow(m)),
          ),
        ),
      );
    }),
  );
  shownQueue = queue.length;
}
