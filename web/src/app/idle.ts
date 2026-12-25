import { perch } from '../character/mascot.ts';
import { byId } from '../ui/dom.ts';
import { state } from './state.ts';
import { cards, transcript } from './view.ts';

const quietAfter = 30_000;
const stageMascot = perch(byId('perch'));
let quiet = false;
let quietTimer = 0;
export const drawPerch = (): void => stageMascot(!state.ready || state.busy || cards.firstChild ? null : transcript.empty ? 'welcome' : quiet && byId('jump').hidden ? 'chat' : null);

export function stir(): void {
  quiet = false;
  clearTimeout(quietTimer);
  quietTimer = window.setTimeout(() => {
    quiet = true;
    drawPerch();
  }, quietAfter);
}

export function startIdle(): void {
  for (const type of ['keydown', 'pointerdown', 'wheel']) {
    addEventListener(type, (event) => {
      if ((event.target as Element).closest?.('#perch')) return;
      stir();
      drawPerch();
    }, { capture: true, passive: true });
  }
}
