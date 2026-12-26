import { perch } from '../character/mascot.ts';
import { byId } from '../ui/dom.ts';
import { state } from './state.ts';
import { cards, transcript } from './view.ts';

const quietAfter = 30_000;
const stageMascot = perch(byId('perch'));
let quiet = false;
let quietTimer = 0;

function stage(): 'welcome' | 'chat' | null {
  if (!state.ready || state.busy || cards.firstChild) return null;
  if (transcript.empty) return 'welcome';
  return quiet && byId('jump').hidden ? 'chat' : null;
}

export const drawPerch = (): void => stageMascot(stage());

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
