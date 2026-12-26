import { AsidePanel } from '../chat/aside.ts';
import { FindBar } from '../chat/find.ts';
import { Transcript } from '../chat/transcript.ts';
import { type Prompt, type Turn } from '../chat/prompt.ts';
import { post, type Session } from '../host.ts';
import { SessionList } from '../panels/sessions.ts';
import { byId } from '../ui/dom.ts';
import { Menu } from '../ui/menu.ts';
import { showNotice } from './notice.ts';
import { state } from './state.ts';

export const links = {
  rewind: (_prompt: Prompt): void => {},
  review: (_turn: Turn, _line: HTMLElement): void => {},
  start: (_resume?: string): void => {},
  open: (_session: Session): void => {},
  drawRecent: (): void => {},
};

export const scroller = byId('scroller');
export const title = byId('title');
export const changes = byId('changes');
export const cards = byId('cards');
export const composer = byId('composer');
export const input = byId<HTMLTextAreaElement>('input');
export const pill = byId<HTMLButtonElement>('model');
export const modeButton = byId<HTMLButtonElement>('mode');
export const send = byId<HTMLButtonElement>('send');
export const working = byId('working');
export const menu = new Menu(byId('menu-place'));
export const panel = new Menu(byId('panel-place'));
export const transcript = new Transcript(
  () => ({ id: state.sessionId, title: state.title }),
  (prompt) => links.rewind(prompt),
  () => state.folder ?? '',
  (tool) => post({ kind: 'moveToBackground', id: tool }),
  (turn, line) => links.review(turn, line),
);
export const find = new FindBar(transcript.el, byId('scroller'), () => (transcript.hasOlder ? () => transcript.showOlder() : undefined), () => input.focus());

export const aside = new AsidePanel((number, question) => {
  if (state.away) {
    showNotice('Continue the session here first.');
    return false;
  }
  if (!state.alive) links.start(state.sessionId || undefined);
  post({ kind: 'sideQuestion', number, question });
  return true;
}, () => input.focus());

export const sessions = new SessionList({
  panel,
  opener: byId('history'),
  post,
  notice: (text) => showNotice(text),
  current: () => state.sessionId,
  isCurrent: (id) => !state.fork && id === state.sessionId,
  open: (session) => links.open(session),
  changed: () => links.drawRecent(),
});

byId('content').prepend(transcript.el);
byId('panel-place').after(find.el);
byId('queue').before(aside.el);
