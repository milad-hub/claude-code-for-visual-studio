import { post } from '../host.ts';
import { openRemote } from '../panels/panels.ts';
import { backgroundTasks } from '../panels/tasks.ts';
import { byId, h } from '../ui/dom.ts';
import { showNotice } from './notice.ts';
import { render } from './render.ts';
import { scrollDown } from './scroll.ts';
import { openSession, settle, start } from './session.ts';
import { preferences, state } from './state.ts';
import { transcript } from './view.ts';

export const forkBlock = (): string | undefined =>
  state.away ? 'Continue the session here first' : state.busy ? 'Stop the reply first' : backgroundTasks().length ? 'Wait until the running tasks finish' : !state.sessionId || transcript.empty ? 'No messages yet' : state.rewindTo || state.rewinding || state.fork ? 'Send a message first' : undefined;

export function forkSession(): void {
  const block = forkBlock();
  if (block) return showNotice(`${block}.`);
  state.fork = true;
  state.cacheEnds = 0;
  state.suggestion = '';
  start(state.sessionId);
  transcript.aside('Your next message continues in a copy. The original session stays as it was.');
  render();
  scrollDown();
}

export const remoteBlock = (): string | undefined =>
  state.away ? 'This session is already open in a terminal' : state.busy ? 'Stop the reply first' : backgroundTasks().length ? 'Wait until the running tasks finish' : !state.sessionId || transcript.empty ? 'No messages yet' : state.rewindTo || state.rewinding ? 'Send a message first' : undefined;

export function startRemote(): void {
  const block = remoteBlock();
  if (block) return showNotice(`${block}.`);
  openRemote(() => {
    const changed = remoteBlock();
    if (changed) return showNotice(`${changed}.`);
    const { model, effort } = preferences;
    post({ kind: 'remoteControl', id: state.sessionId, model, effort, mode: state.mode, ...(state.browser ? { browser: true } : {}) });
  });
}

export function onHandedOff(): void {
  state.alive = false;
  state.run = -1;
  state.away = true;
  settle();
  drawAway();
  render();
  byId('away').querySelector('button')?.focus();
}

export function drawAway(): void {
  const bar = byId('away');
  bar.hidden = !state.away;
  if (!state.away) return;
  bar.replaceChildren(
    h('span', { class: 'update-text' }, 'This session is open in a terminal with Remote Control. Close it there, then continue here.'),
    h('button', { class: 'secondary', click: () => openSession({ id: state.sessionId, title: state.title }) }, 'Continue here'),
  );
}
