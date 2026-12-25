import { DraftKeeper, lastSession, onlyChat, readKept } from '../chat/kept.ts';
import { drawTip } from '../chat/welcome.ts';
import { type HostMessage, post } from '../host.ts';
import { closeDialog } from '../ui/dialog.ts';
import { byId, h } from '../ui/dom.ts';
import { setDraft } from './composer.ts';
import { showNotice } from './notice.ts';
import { render } from './render.ts';
import { drawRecent, newSession, openSession, resetConversation, restore } from './session.ts';
import { state } from './state.ts';
import { checkUpdate } from './updates.ts';
import { input, notice, sessions, transcript } from './view.ts';

export function onState(message: Extract<HostMessage, { kind: 'state' }>): void {
  const moved = state.folder !== null && state.folder !== message.folder;
  state.folder = message.folder;
  state.solution = message.solution ?? '';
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
  }
}

export const drafts = new DraftKeeper();
let welcomed = '';
let lastOpen = '';

async function welcomeBack(folder: string): Promise<void> {
  if (welcomed === folder) return;
  welcomed = folder;
  lastOpen = '';
  const last = lastSession(folder);
  if (!(await onlyChat(folder)) || state.folder !== folder) return;
  lastOpen = last;
  drawRecent();
  const kept = readKept(folder);
  if (!kept || input.value) return;
  setDraft({ text: kept.text, files: kept.files });
  if (kept.reread.length) post({ kind: 'readFiles', paths: kept.reread });
  if (kept.lost) showNotice('Your unsent text is back. Pasted pictures were not kept.');
}

export function drawContinue(): void {
  const session = lastOpen && !state.sessionId ? sessions.find(lastOpen) : undefined;
  const button = byId('continue');
  button.hidden = !session;
  if (!session) return;
  button.replaceChildren('Continue ', h('strong', {}, session.title));
  button.title = session.title;
  button.onclick = () => openSession(session);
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

function setup(message: Extract<HostMessage, { kind: 'state' }>): void {
  const choose = h('button', { class: message.trusted ? 'primary' : 'secondary', click: () => post({ kind: 'chooseFolder' }) }, 'Choose folder');
  if (!message.installed)
    showNotice(h('div', { class: 'setup' }, h('h2', {}, 'Claude CLI not found'), h('p', {}, 'Install the claude command line tool, sign in once in a terminal, then try again.'), h('button', { class: 'primary', click: () => post({ kind: 'ready' }) }, 'Try again')));
  else if (!message.folder) showNotice(h('div', { class: 'setup' }, h('h2', {}, 'No folder open'), h('p', {}, 'Open a solution or a folder, or choose one for this chat.'), choose));
  else
    showNotice(
      h(
        'div',
        { class: 'setup' },
        h('h2', {}, 'Do you trust this folder?'),
        h('p', { class: 'path' }, message.folder),
        h('p', {}, 'Files in this folder can change how the assistant behaves, and it can read, edit and run code here. Continue only if you trust its contents.'),
        h('div', { class: 'card-buttons' }, choose, h('button', { class: 'primary', click: () => post({ kind: 'trust' }) }, 'Trust this folder')),
      ),
    );
  render();
}
