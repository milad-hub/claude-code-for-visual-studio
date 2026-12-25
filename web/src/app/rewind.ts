import { join } from '../chat/attachments.ts';
import { type Choice, choiceCard } from '../chat/cards.ts';
import { type Prompt } from '../chat/transcript.ts';
import { type CliEvent, post } from '../host.ts';
import { byId, h } from '../ui/dom.ts';
import { type Item } from '../ui/menu.ts';
import { draft, setDraft } from './composer.ts';
import { showNotice } from './notice.ts';
import { drawCards } from './requests.ts';
import { newSession, start } from './session.ts';
import { requests, state } from './state.ts';
import { cards, input, menu, panel, transcript } from './view.ts';

export function leftRewind(): boolean {
  if (state.rewinding?.restoring) showNotice('Wait until the files are restored.');
  else if (state.rewinding) closeRewind();
  return !state.rewinding;
}

export function previewRewind(prompt: Prompt, edit = false): void {
  if (state.away) return showNotice('Continue the session here before you rewind.');
  if (state.busy || !state.sessionId) {
    showNotice('Stop the reply before you rewind.');
    return;
  }
  if (state.rewinding && (state.rewinding.restoring || !cards.firstChild)) return;
  if (!state.alive) start(state.sessionId);
  state.rewinding = { prompt, conversation: false, edit };
  post({ kind: 'rewindPreview', id: prompt.id });
}

function closeRewind(): void {
  state.rewinding = null;
  drawCards();
}

export function showRewind(data: CliEvent, error = ''): void {
  const current = state.rewinding;
  if (!current || state.busy || requests.size) return;
  const files: string[] = data.filesChanged ?? [];
  const code = !!data.canRewind && files.length > 0;
  const restore = (conversation: boolean): void => {
    current.conversation = conversation;
    current.restoring = true;
    drawCards();
    post({ kind: 'rewindFiles', id: current.prompt.id });
  };
  const talk = (): void => {
    closeRewind();
    rewindConversation(current.prompt);
  };
  if (current.edit && data.canRewind && !code) return talk();
  const choices: Choice[] = [
    ...(code ? [{ label: 'Rewind code and conversation', run: () => restore(true) }] : []),
    { label: code ? 'Rewind conversation only' : 'Rewind conversation', run: talk },
    ...(code ? [{ label: 'Rewind code only', run: () => restore(false) }] : []),
    { label: 'Fork session from here', run: () => (closeRewind(), rewindConversation(current.prompt, true)) },
    { label: 'Cancel', run: closeRewind },
  ];
  const reason = error || data.error || (data.canRewind ? 'No file changes to undo.' : 'File changes cannot be undone for this message.');
  const details = code
    ? [h('div', {}, `These files go back to how they were before this message, including edits you made since (+${data.insertions ?? 0} −${data.deletions ?? 0}):`), h('div', { class: 'path' }, ...files.map((f) => h('div', {}, f))), h('div', { class: 'muted' }, 'Changes made by shell commands or subagents are not undone.')]
    : [h('div', { class: 'muted' }, String(reason))];
  const card = choiceCard('Rewind to before this message?', [h('div', { class: 'rewind-prompt' }, current.prompt.text || 'Image'), ...details], choices);
  menu.close();
  cards.dataset.id = 'rewind';
  cards.replaceChildren(card);
  card.focus();
}

function rewindConversation(prompt: Prompt, fork = false): void {
  const next = join(prompt, draft());
  if (prompt.first && !state.partial) newSession();
  else {
    transcript.cut(prompt);
    state.rewindTo = prompt.id;
    state.cacheEnds = 0;
    state.fork = fork;
    start(state.sessionId);
  }
  setDraft(next);
  input.focus();
}

export function onRewound(data: CliEvent): void {
  const current = state.rewinding;
  closeRewind();
  if (!current) return;
  if (!data.canRewind) {
    showNotice(String(data.error ?? 'The files could not be restored.'));
    return;
  }
  if (current.conversation) rewindConversation(current.prompt);
  showNotice(data.skippedLinks ? `Files restored, except ${data.skippedLinks} linked files.` : 'Files restored.');
}

export function openRewind(): void {
  const items = transcript.rewindable.toReversed().map((p): Item => ({ label: p.text.split('\n')[0] || 'Image', run: () => previewRewind(p) }));
  panel.open({ kind: 'sessions', label: 'Rewind', groups: [{ items }], tab: 'Rewind to before', filter: 'Search messages…', empty: 'No messages to rewind to' }, byId('commands'));
}
