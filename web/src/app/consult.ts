import { type ConsultWish, wishText } from '../chat/consult.ts';
import { type ConsultChoice, post } from '../host.ts';
import { change, consults, followOthers, letConsult } from './advisers.ts';
import { hand } from './deliver.ts';
import { showNotice } from './notice.ts';
import { render } from './render.ts';
import { leftRewind } from './requests.ts';
import { flip } from './settings.ts';
import { state } from './state.ts';
import { consult, menu } from './view.ts';

export function toggleConsultSelf(): void {
  flip(() => letConsult(!state.consultSelf));
  render();
}

export function startConsult(wish: ConsultWish): void {
  if (state.away) return showNotice('Continue the session here first.');
  if (!leftRewind()) return;
  consult.asked(wish);
  hand({ text: wishText(wish), files: wish.files ?? [] });
}

export function toggleConsult(): void {
  flip(() => change({ on: !consults() }));
  switched();
}

export function consultWith(choice: ConsultChoice): void {
  change({ on: true, choice });
  switched();
}

function switched(): void {
  if (consults()) post({ kind: 'advisers' });
  else {
    consult.close(false);
    letConsult(false);
  }
  menu.refresh();
  render();
}

export const startConsulting = (): void => followOthers(switched);
