import { sideQuestion } from '../chat/side-question.ts';
import { used } from '../chat/attachments.ts';
import type { ConsultWish } from '../chat/consult.ts';
import { keepPast } from '../chat/past.ts';
import { wishOf } from './advisers.ts';
import { openConsult } from './consult-menu.ts';
import { hand } from './deliver.ts';
import { showNotice } from './notice.ts';
import { setDraft } from './render.ts';
import { leftRewind } from './requests.ts';
import { leave, newSession } from './session.ts';
import { commandPanels } from './slash.ts';
import { attached, state } from './state.ts';
import { aside, consult, input } from './view.ts';

export function submit(): void {
  const text = input.value.trim();
  if (!text || !state.ready) return;
  const shown = text === '/clear' ? () => leave(newSession) : commandPanels[/^\/([\w-]+)$/.exec(text)?.[1] ?? ''];
  if (shown) {
    input.value = '';
    return shown();
  }
  const side = sideQuestion.exec(text);
  if (side) {
    if (state.away) return showNotice('Continue the session here first.');
    if (used(text, attached).length) return showNotice('A side question cannot use attached files. Remove them, or send a normal message.');
    setDraft({ text: '', files: [] });
    if (side[1]) aside.ask(side[1]);
    else aside.open();
    return;
  }
  sendOn(text, wishOf(text));
}

function sendOn(text: string, wish: ConsultWish | null): void {
  if (wish?.action === 'ask' && !wish.text) {
    setDraft({ text: '', files: [] });
    return openConsult();
  }
  if (!leftRewind()) return;
  const message = { text, files: used(text, attached) };
  if (wish) consult.asked({ ...wish, files: message.files });
  setDraft({ text: '', files: [] });
  if (state.folder) keepPast(state.folder, message);
  hand(message);
}
