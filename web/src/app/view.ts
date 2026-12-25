import { AsidePanel } from '../chat/aside.ts';
import { FindBar } from '../chat/find.ts';
import { Transcript } from '../chat/transcript.ts';
import { post } from '../host.ts';
import { SessionList } from '../panels/sessions.ts';
import { byId } from '../ui/dom.ts';
import { Menu } from '../ui/menu.ts';
import { reviewTurn } from './changes.ts';
import { showNotice } from './notice.ts';
import { previewRewind } from './rewind.ts';
import { drawRecent, leave, openSession, start } from './session.ts';
import { state } from './state.ts';

export const scroller = byId('scroller');
export const title = byId('title');
export const changes = byId('changes');
export const notice = byId('notice');
export const cards = byId('cards');
export const composer = byId('composer');
export const input = byId<HTMLTextAreaElement>('input');
export const pill = byId<HTMLButtonElement>('model');
export const modeButton = byId<HTMLButtonElement>('mode');
export const send = byId<HTMLButtonElement>('send');
export const working = byId('working');
export const menu = new Menu(byId('menu-place'));
export const panel = new Menu(byId('panel-place'));
export const transcript = new Transcript(() => ({ id: state.sessionId, title: state.title }), (prompt) => previewRewind(prompt), () => state.folder ?? '', (tool) => post({ kind: 'moveToBackground', id: tool }), (turn, line) => reviewTurn(turn, line));
export const find = new FindBar(transcript.el, byId('scroller'), () => (transcript.hasOlder ? () => transcript.showOlder() : undefined), () => input.focus());

export const aside = new AsidePanel((number, question) => {
  if (!state.alive) start(state.sessionId || undefined);
  post({ kind: 'sideQuestion', number, question });
}, () => input.focus());

export const sessions = new SessionList({
  panel,
  opener: byId('history'),
  post,
  notice: (text) => showNotice(text),
  current: () => state.sessionId,
  isCurrent: (id) => !state.fork && id === state.sessionId,
  open: (session) => leave(() => openSession(session)),
  changed: () => drawRecent(),
});

byId('content').prepend(transcript.el);
byId('panel-place').after(find.el);
byId('queue').before(aside.el);
