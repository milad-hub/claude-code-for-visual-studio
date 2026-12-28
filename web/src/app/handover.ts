import { post } from '../host.ts';
import { openRemote } from '../panels/remote.ts';
import { backgroundTasks } from '../panels/tasks.ts';
import { byId } from '../ui/dom.ts';
import { showNotice } from './notice.ts';
import { render } from './render.ts';
import { scrollDown } from './scroll.ts';
import { drawAway } from './session.ts';
import { preferences, state } from './state.ts';
import { settle, start } from './turn.ts';
import { transcript } from './view.ts';

function blocked(away: string, changed: boolean): string | undefined {
  if (state.away) return away;
  if (state.busy) return 'Stop the reply first';
  if (backgroundTasks().length) return 'Wait until the running tasks finish';
  if (!state.sessionId || transcript.empty) return 'No messages yet';
  return changed ? 'Send a message first' : undefined;
}

const rewinds = (): boolean => !!state.rewindTo || !!state.rewinding;
export const forkBlock = (): string | undefined => blocked('Continue the session here first', rewinds() || state.fork);
const notAllowed = 'Remote Control is not available for this account. Your organization may have turned it off';
export const remoteBlock = (): string | undefined =>
  state.remoteAllowed ? blocked('This session is already open in a terminal', rewinds()) : notAllowed;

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
