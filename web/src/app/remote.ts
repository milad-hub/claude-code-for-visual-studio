import { type CliEvent, post } from '../host.ts';
import { askAlways, openRemote } from '../panels/remote.ts';
import { redrawPanels, save } from '../panels/shared.ts';
import { handToTerminal, terminalBlock } from './handover.ts';
import { showNotice } from './notice.ts';
import { onRead } from './queue.ts';
import { render } from './render.ts';
import { nearBottom, scrollDown } from './scroll.ts';
import { flip } from './settings.ts';
import { queue, state } from './state.ts';
import { start } from './turn.ts';
import { transcript } from './view.ts';

const notAllowed = 'Remote Control is not available for this account. Your organization may have turned it off';

export function remoteBlock(): string | undefined {
  if (!state.remoteAllowed) return notAllowed;
  if (state.away) return 'This session is already open in a terminal';
  return state.ready ? undefined : 'Open a folder first';
}

function become(remote: typeof state.remote, link = ''): void {
  state.remote = remote;
  state.remoteLink = link;
  render();
  redrawPanels();
}

export function turnRemote(on: boolean): void {
  if (on && !state.alive) start(state.sessionId || undefined);
  if (on) become('starting');
  else become('stopping', state.remoteLink);
  post({ kind: on ? 'remoteOn' : 'remoteOff' });
}

export function showRemote(): void {
  const block = remoteBlock();
  if (block) return showNotice(`${block}.`);
  openRemote({ now: () => state, turn: turnRemote, terminalBlock, handToTerminal });
}

export function onRemoteStart(data: CliEvent): void {
  state.remoteAllowed = data.remote_control_available !== false;
  state.remoteAlways = data.remote_control_auto_enable === true;
  const { remote } = state;
  if (state.remoteAllowed && remote !== 'stopping' && (remote || state.remoteAlways)) turnRemote(true);
  else become('');
}

export function onRemoteOn(data: CliEvent, error: string | undefined): void {
  if (error !== undefined) {
    if (state.remote === 'starting') showNotice(error);
    return become('');
  }
  const link = String(data.session_url ?? '');
  if (state.remote === 'starting' && link.startsWith('https://claude.ai/')) become('on', link);
}

export function onRemoteOff(_: CliEvent, error: string | undefined): void {
  if (state.remote !== 'stopping') return;
  if (error === undefined) return become('');
  become('on', state.remoteLink);
  showNotice(`Remote Control is still on. ${error}`);
}

export function onBridge({ state: now, detail }: CliEvent): void {
  if (!state.remoteLink || state.remote === 'stopping') return;
  if (now === 'failed') {
    become('');
    showNotice(`Remote Control stopped. ${detail ?? ''}`.trim());
  } else if (now !== 'ready') become(now === 'connected' ? 'on' : 'starting', state.remoteLink);
}

export function onReplay(event: CliEvent): void {
  const own = queue.some((message) => message.id === event.uuid) || transcript.rewindable.some((prompt) => prompt.id === event.uuid);
  if (own || !state.remote) return onRead(event.uuid);
  const follow = nearBottom();
  if (!transcript.addElsewhere(event)) return;
  if (!state.busy) state.since = Date.now();
  state.busy = true;
  state.suggestion = transcript.lastFailure = '';
  render();
  if (follow) scrollDown();
}

export function toggleRemoteAlways(): void {
  const set = (on: boolean): void => {
    state.remoteAlways = on;
    save({ kind: 'setRemoteAlways', on });
  };
  if (state.remoteAlways) return flip(() => set(false));
  askAlways(() => {
    set(true);
    if (!state.remote) turnRemote(true);
  });
}
