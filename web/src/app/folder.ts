import { lastSession, onlyChat } from '../chat/kept.ts';
import { drawTip } from '../chat/welcome.ts';
import { type HostMessage, post, type Setup } from '../host.ts';
import { onSetup, openSetup } from '../panels/setup.ts';
import { closeDialog } from '../ui/dialog.ts';
import { h } from '../ui/dom.ts';
import { notice, showNotice } from './notice.ts';
import { render } from './render.ts';
import { drawRecent, newSession, resetConversation, restore } from './session.ts';
import { state } from './state.ts';
import { checkUpdate } from './updates.ts';
import { sessions, transcript } from './view.ts';
import { drawWorktree } from './worktree.ts';

export function onState(message: Extract<HostMessage, { kind: 'state' }>): void {
  const moved = state.folder !== null && state.folder !== message.folder;
  state.folder = message.folder;
  state.solution = message.solution ?? '';
  state.tree = message.tree ?? '';
  drawWorktree(!!message.treeShown);
  const ready = message.installed && message.trusted && !!message.folder;
  if (moved || !ready) {
    closeDialog(false);
    sessions.reset();
    drawRecent();
    drawTip(false);
  }
  if (!ready) {
    state.ready = false;
    resetConversation();
    setup(message);
    return;
  }
  notice.hidden = true;
  if (!state.ready || moved) {
    state.ready = true;
    if (message.resume) restore(message.resume);
    else newSession();
    void welcomeBack(message.folder!);
    checkUpdate();
    checkSignIn();
  }
}

const checkedDay = 'setup-checked';
function checkSignIn(): void {
  const today = new Date().toDateString();
  if (localStorage.getItem(checkedDay) === today) return;
  localStorage.setItem(checkedDay, today);
  post({ kind: 'checkSetup' });
}

export function onSetupFound(setup: Setup): void {
  const warning = onSetup(setup);
  if (warning) showNotice(`${warning} Type /login to sign in${setup.signedIn === false ? '' : ' again'}.`);
}

let welcomed = '';
async function welcomeBack(folder: string): Promise<void> {
  if (welcomed === folder) return;
  welcomed = folder;
  state.lastOpen = '';
  const last = lastSession(folder);
  if (!(await onlyChat(folder)) || state.folder !== folder) return;
  state.lastOpen = last;
  drawRecent();
}

export function onFolderChanged(folder: string | null): void {
  if (folder === state.folder && state.ready) return;
  if (transcript.empty) {
    closeDialog(false);
    state.ready = false;
    post({ kind: 'ready' });
  } else {
    state.stale = true;
    showNotice(`This chat stays in ${state.folder}. New sessions use ${folder ?? 'the folder you choose'}.`);
  }
}

function installPage(): HTMLElement {
  const retry = h('button', { class: 'secondary', click: () => post({ kind: 'ready' }) }, 'Try again');
  const install = h('button', { class: 'primary', click: () => {
    post({ kind: 'installClaude' });
    install.className = 'secondary';
    retry.className = 'primary';
  } }, 'Install Claude Code');
  return h(
    'div',
    { class: 'setup' },
    h('h2', {}, 'Claude Code is not installed'),
    h('p', {}, 'This chat uses the claude command line tool, and it was not found. The button opens a terminal and runs the official installer:'),
    h('p', { class: 'path' }, 'irm https://claude.ai/install.ps1 | iex'),
    h('p', {}, 'When the terminal says that it is done, choose Try again.'),
    h('div', { class: 'card-buttons' }, h('button', { class: 'secondary', click: openSetup }, 'Check the setup'), retry, install),
  );
}

function setup(message: Extract<HostMessage, { kind: 'state' }>): void {
  const choose = h('button', { class: message.trusted ? 'primary' : 'secondary', click: () => post({ kind: 'chooseFolder' }) }, 'Choose folder');
  if (!message.installed)
    showNotice(installPage());
  else if (!message.folder)
    showNotice(h('div', { class: 'setup' }, h('h2', {}, 'No folder open'), h('p', {}, 'Open a solution or a folder, or choose one for this chat.'), choose));
  else
    showNotice(
      h(
        'div',
        { class: 'setup' },
        h('h2', {}, 'Do you trust this folder?'),
        h('p', { class: 'path' }, message.folder),
        h(
          'p',
          {},
          'Files in this folder can change how the assistant behaves, and it can read, edit and run code here. Continue only if you trust its contents.',
        ),
        h('div', { class: 'card-buttons' }, choose, h('button', { class: 'primary', click: () => post({ kind: 'trust' }) }, 'Trust this folder')),
      ),
    );
  render();
}
