import { join } from '../chat/attachments.ts';
import { bookmarks } from '../chat/bookmarks.ts';
import { drawTip } from '../chat/welcome.ts';
import { type CliEvent, post, type Session } from '../host.ts';
import { openSetup } from '../panels/setup.ts';
import { clearTasks } from '../panels/tasks.ts';
import { byId, h } from '../ui/dom.ts';
import { type Item } from '../ui/menu.ts';
import { say } from '../ui/say.ts';
import { takeAsked } from './asked.ts';
import { drawChanges } from './changes.ts';
import { runQueue } from './deliver.ts';
import { draft, drafts, openSessionId } from './draft.ts';
import { drawTasks } from './meters.ts';
import { notice, showNotice } from './notice.ts';
import { drawQueue, giveBack } from './queue.ts';
import { render, setDraft } from './render.ts';
import { clearRequests, drawCards } from './requests.ts';
import { scrollDown } from './scroll.ts';
import { attached, preferences, queue, state } from './state.ts';
import { settle, start, tellEnd, trackCache } from './turn.ts';
import { aside, changes, consult, find, input, panel, sessions, transcript } from './view.ts';

export function putTextAway(next: string): void {
  giveBack(() => true);
  if (openSessionId() === next || !drafts.leave({ ...draft(), cursor: input.selectionStart })) return;
  input.value = '';
  attached.length = 0;
}

export async function bringTextBack(): Promise<void> {
  if (!state.folder || drafts.holds(state.folder, openSessionId())) return;
  const kept = await drafts.take(state.folder, openSessionId());
  if (!kept) return;
  setDraft(join(draft(), kept));
  const cursor = input.value.length - kept.text.length + kept.cursor;
  input.setSelectionRange(cursor, cursor);
  if (kept.reread.length) post({ kind: 'readFiles', paths: kept.reread });
  if (kept.lost) showNotice('Your unsent text is back. Pasted pictures and very long pasted texts were not kept.');
}

export function newSession(keepsMode = false): void {
  putTextAway('');
  resetConversation();
  state.title = '';
  if (state.stale) state.ready = false;
  else void bringTextBack();
  if (state.ready) start('', false, keepsMode);
  else post({ kind: 'ready' });
  state.stale = false;
  if (state.ready) post({ kind: 'listSessions' });
  render();
  input.focus();
  takeAsked();
}

export function resetConversation(): void {
  aside.close(false);
  consult.close(false);
  state.consultSelf = false;
  transcript.clear();
  state.rewinding = null;
  state.rewindTo = '';
  state.partial = false;
  state.flaggedEnd = state.ended = '';
  state.planModel = '';
  state.fork = false;
  state.away = false;
  state.remote = state.remoteLink = '';
  drawAway();
  state.browser = !!preferences.browserDefault;
  state.context = null;
  clearRequests();
  queue.length = 0;
  state.between = state.askedStop = false;
  state.suggestion = '';
  clearTasks();
  drawTasks();
  byId('context').hidden = true;
  state.sessionId = state.restoring = '';
  state.busy = false;
  state.cacheEnds = 0;
  changes.hidden = true;
  drawCards();
  drawQueue();
}

export function openSession(session: Pick<Session, 'id' | 'title'>, reveal = '', words = ''): void {
  const known = sessions.find(session.id);
  if (known?.gone) return showNotice('Its worktree was removed. To go on in the main folder, right-click the session and choose Resume in Terminal.');
  if (!known || (known.tree ?? '') === state.tree) return show(session, reveal, words);
  putTextAway(session.id);
  state.reveal = reveal;
  state.words = words;
  post({ kind: 'openElsewhere', id: session.id });
}

function show(session: Pick<Session, 'id' | 'title'>, reveal: string, words: string): void {
  putTextAway(session.id);
  resetConversation();
  state.title = session.title;
  state.sessionId = state.restoring = session.id;
  void bringTextBack();
  state.reveal = reveal;
  state.words = words;
  post({ kind: 'history', id: session.id });
  start(session.id, true);
  render();
}

export function restore(id: string): void {
  show({ id, title: '' }, state.reveal, state.words);
  post({ kind: 'title', id });
  post({ kind: 'listSessions' });
}

export function onExit(code: number, error: string): void {
  state.rewinding = null;
  const wasBusy = state.busy;
  aside.stop('The chat ended before the answer came.');
  clearTasks();
  drawTasks();
  transcript.idle();
  state.alive = false;
  state.remote = state.remoteLink = '';
  state.flaggedEnd = '';
  state.stopping = state.askedStop = state.between = false;
  giveBack(() => true);
  settle();
  if (wasBusy) tellEnd(true);
  const ended = `The claude process ended (code ${code}). Your next message continues this session.`;
  if (wasBusy || error) transcript.note(error || ended, true, ['Check the setup', openSetup]);
  render();
}

export function onHistory(records: CliEvent[], partial: boolean): void {
  state.restoring = '';
  transcript.load(records);
  drawChanges();
  state.partial = partial;
  if (partial) showNotice('This is a long session. Only the latest part is shown.');
  const last = records.findLast((r) => r.type === 'assistant');
  if (last?.timestamp) trackCache(last.message?.usage, Date.parse(last.timestamp));
  render();
  if (!state.reveal || !transcript.reveal(state.reveal)) scrollDown();
  if (state.words) find.look(state.words);
  state.reveal = state.words = '';
  takeAsked();
  if (!state.busy && queue.length) runQueue();
}

export function onSessions(items: Session[], archived = false): void {
  sessions.receive(items, archived);
  const current = sessions.find(state.sessionId);
  if (current) state.title = current.title;
  drawRecent();
  render();
}

export function drawRecent(): void {
  sessions.drawRecent(byId('recent'));
  drawTip(!sessions.recent.length);
  drawContinue();
}

export function exportSession(): void {
  void navigator.clipboard.writeText(transcript.asText()).then(() => showNotice('Session copied to the clipboard.'));
}

export function openBookmarks(): void {
  const items = bookmarks().map((b): Item => ({
    label: b.text.split('\n')[0]!.replace(/[*_`#]/g, ''),
    detail: b.title,
    run: () => {
      if (b.session === state.sessionId) transcript.reveal(b.id);
      else leave(() => openSession({ id: b.session, title: b.title }, b.id));
    },
  }));
  panel.open(
    { kind: 'sessions', label: 'Bookmarks', groups: [{ items }], tab: 'Bookmarks', filter: 'Search bookmarks…', empty: 'No saved responses yet' },
    byId('bookmarks'),
  );
}

export function leave(then: () => void): void {
  if (state.rewinding?.restoring) return showNotice('Wait until the files are restored.');
  if (!state.busy) return then();
  showNotice(
    h(
      'div',
      { class: 'setup' },
      h('p', {}, 'A reply is still running. Leaving stops it.'),
      h(
        'div',
        { class: 'card-buttons' },
        h('button', { class: 'secondary', click: () => void (notice.hidden = true) }, 'Stay'),
        h('button', { class: 'primary', click: () => ((notice.hidden = true), then()) }, 'Stop and leave'),
      ),
    ),
  );
}

function drawContinue(): void {
  const session = state.lastOpen && !openSessionId() ? sessions.find(state.lastOpen) : undefined;
  const button = byId('continue');
  button.hidden = !session;
  if (!session) return;
  const unsent = !!state.folder && drafts.has(state.folder, session.id);
  button.replaceChildren('Continue ', h('strong', {}, session.title), unsent ? ' with unsent text' : '');
  button.title = session.title;
  button.onclick = () => openSession(session);
}

export function drawAway(): void {
  const bar = byId('away');
  const was = bar.hidden;
  bar.hidden = !state.away;
  if (!state.away) return;
  const text = 'This session is open in a terminal with Remote Control. Close it there, then continue here.';
  if (was) say(text);
  bar.replaceChildren(
    h('span', { class: 'update-text' }, text),
    h('button', { class: 'secondary', click: () => openSession({ id: state.sessionId, title: state.title }) }, 'Continue here'),
  );
}
