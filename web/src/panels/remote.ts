import { closeDialog, note } from '../ui/dialog.ts';
import { type Child, h } from '../ui/dom.ts';
import { button, first, https, show } from './shared.ts';

interface Remote {
  now: () => { remote: string; remoteLink: string };
  turn: (on: boolean) => void;
  terminalBlock: () => string | undefined;
  handToTerminal: () => void;
}

const what = 'Continue this session from claude.ai/code or the Claude mobile app. Claude runs on this computer, so keep this chat open.';
const stored = 'While Remote Control is connected, this session, with your messages, the replies and tool activity, is stored on Anthropic servers.';
const cancel = (): HTMLElement => first(button('Cancel', () => closeDialog()));
const buttons = (...items: Child[]): HTMLElement => h('div', { class: 'dialog-buttons' }, ...items);

function leave(run: () => void): () => void {
  return () => {
    closeDialog();
    run();
  };
}

function offer(remote: Remote): Child[] {
  const block = remote.terminalBlock();
  const terminal = button('Open in terminal instead', leave(remote.handToTerminal), 'dialog-button', !!block);
  terminal.title = block ?? 'This chat stops here and opens in a terminal. Close it there before you continue here.';
  return [note(what), note(stored), buttons(button('Turn on', () => remote.turn(true), 'dialog-button primary'), terminal, cancel())];
}

function connected(remote: Remote): Child[] {
  const { remoteLink: link } = remote.now();
  const copy = button('Copy link', () => {
    void navigator.clipboard.writeText(link).then(() => (copy.textContent = 'Copied'));
  });
  return [
    note('This session is on claude.ai/code and in the Claude mobile app. Keep this chat open.'),
    h('p', { class: 'remote-link' }, link),
    buttons(first(button('Open in browser', () => https(link), 'dialog-button primary')), copy, button('Turn off', () => remote.turn(false))),
  ];
}

function draw(remote: Remote): Child[] {
  const { remote: now } = remote.now();
  if (now === 'on') return connected(remote);
  if (now === 'starting') return [note('Connecting…', 'quiet'), buttons(button('Turn off', () => remote.turn(false)))];
  return now === 'stopping' ? [note('Turning off…', 'quiet')] : offer(remote);
}

export const openRemote = (remote: Remote): void => show({ name: 'remote', title: 'Remote Control', draw: () => draw(remote) });

export function askAlways(run: () => void): void {
  show({
    name: 'remote-always',
    title: 'Remote Control for all sessions',
    draw: () => [
      note('Every Claude Code session on this computer, here and in a terminal, connects to claude.ai/code and the Claude mobile app by itself.'),
      note('Those sessions, with your messages, the replies and tool activity, are stored on Anthropic servers.'),
      buttons(button('Turn on for all sessions', leave(run), 'dialog-button primary'), cancel()),
    ],
  });
}
