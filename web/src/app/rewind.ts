import { join } from '../chat/attachments.ts';
import { type Choice, choiceCard } from '../chat/cards.ts';
import { type Prompt } from '../chat/prompt.ts';
import { type CliEvent, post } from '../host.ts';
import { byId, h } from '../ui/dom.ts';
import { type Item } from '../ui/menu.ts';
import { draft } from './draft.ts';
import { showNotice } from './notice.ts';
import { setDraft } from './render.ts';
import { closeRewind, drawCards } from './requests.ts';
import { newSession } from './session.ts';
import { requests, state } from './state.ts';
import { start } from './turn.ts';
import { cards, input, menu, panel, transcript } from './view.ts';

type Rewinding = NonNullable<typeof state.rewinding>;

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

function rewindChoices(current: Rewinding, code: boolean): Choice[] {
  const restore = (conversation: boolean) => (): void => {
    current.conversation = conversation;
    current.restoring = true;
    drawCards();
    post({ kind: 'rewindFiles', id: current.prompt.id });
  };
  const talk = (fork: boolean) => (): void => {
    closeRewind();
    rewindConversation(current.prompt, fork);
  };
  const end = [{ label: 'Fork session from here', run: talk(true) }, { label: 'Cancel', run: closeRewind }];
  if (!code) return [{ label: 'Rewind conversation', run: talk(false) }, ...end];
  return [
    { label: 'Rewind code and conversation', run: restore(true) },
    { label: 'Rewind conversation only', run: talk(false) },
    { label: 'Rewind code only', run: restore(false) },
    ...end,
  ];
}

function codeDetails(files: string[], { insertions = 0, deletions = 0 }: CliEvent): HTMLElement[] {
  const about = 'These files go back to how they were before this message, including edits you made since';
  return [
    h('div', {}, `${about} (+${insertions} −${deletions}):`),
    h('div', { class: 'path' }, ...files.map((file) => h('div', {}, file))),
    h('div', { class: 'muted' }, 'Changes made by shell commands or subagents are not undone.'),
  ];
}

export function showRewind(data: CliEvent, error = ''): void {
  const current = state.rewinding;
  if (!current) return;
  if (state.busy || requests.size) {
    state.rewinding = null;
    return;
  }
  const files: string[] = data.filesChanged ?? [];
  const code = !!data.canRewind && files.length > 0;
  if (current.edit && data.canRewind && !code) {
    closeRewind();
    return rewindConversation(current.prompt);
  }
  const reason = error || data.error || (data.canRewind ? 'No file changes to undo.' : 'File changes cannot be undone for this message.');
  const details = code ? codeDetails(files, data) : [h('div', { class: 'muted' }, String(reason))];
  const prompt = h('div', { class: 'rewind-prompt' }, current.prompt.text || 'Image');
  const card = choiceCard('Rewind to before this message?', [prompt, ...details], rewindChoices(current, code));
  menu.close();
  cards.dataset.id = 'rewind';
  cards.replaceChildren(card);
  card.focus();
}

function rewindConversation(prompt: Prompt, fork = false): void {
  const next = join(prompt, draft());
  if (prompt.first && !state.partial) {
    setDraft({ text: '', files: [] });
    newSession(true);
  } else {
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
  panel.open(
    { kind: 'sessions', label: 'Rewind', groups: [{ items }], tab: 'Rewind to before', filter: 'Search messages…', empty: 'No messages to rewind to' },
    byId('commands'),
  );
}
