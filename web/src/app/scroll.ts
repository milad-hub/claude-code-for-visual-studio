import { byId, calm } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { input, scroller, transcript } from './view.ts';

export const nearBottom = (): boolean => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 60;
let seen = 0;
export function scrollDown(): void {
  scroller.scrollTop = scroller.scrollHeight;
  seen = scroller.scrollTop;
}
const jump = byId('jump');
let unseen = false;
let jumping = false;

export function drawJump(added = false): void {
  unseen ||= added;
  jump.hidden = nearBottom();
  if (jump.hidden) unseen = false;
  jump.classList.toggle('fresh', unseen);
  jump.dataset.tip = jump.ariaLabel = unseen ? 'Jump to bottom: new messages' : 'Jump to bottom';
}

let pinned = true;

function onGrow(): void {
  const movedUp = scroller.scrollTop < seen - 1;
  if (pinned && !movedUp) scrollDown();
}

const topOf = (el: Element): number => el.getBoundingClientRect().top - scroller.getBoundingClientRect().top;

function goTo(turn: Element): void {
  scroller.scrollTop += topOf(turn);
}

export function nextPrompt(back: boolean): void {
  const find = (): Element | undefined => {
    const turns = [...transcript.el.querySelectorAll('.turn:has(> .bubble-row)')];
    return back ? turns.findLast((turn) => topOf(turn) < -4) : turns.find((turn) => topOf(turn) > 4);
  };
  let turn = find();
  while (!turn && back && transcript.hasOlder) {
    transcript.showOlder();
    turn = find();
  }
  if (turn) goTo(turn);
  else if (!back) scrollDown();
}

function onPrompt({ target }: MouseEvent): void {
  const row = (target as Element).closest('.bubble-row');
  const turn = row?.parentElement;
  if (!turn || (target as Element).closest('a, button') || !getSelection()?.isCollapsed) return;
  if (topOf(row) > topOf(turn) + 1) goTo(turn);
}

export function startScroll(): void {
  scroller.addEventListener('scroll', () => {
    pinned = nearBottom();
    seen = scroller.scrollTop;
    drawJump();
  });
  transcript.el.addEventListener('click', onPrompt);
  jump.append(icon('bottom'));
  jump.addEventListener('click', () => {
    jumping = true;
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: calm() ? 'instant' : 'smooth' });
    input.focus({ preventScroll: true });
  });
  scroller.addEventListener('scrollend', () => {
    if (jumping) scrollDown();
    jumping = false;
  });
  for (const name of ['wheel', 'pointerdown', 'keydown']) document.addEventListener(name, () => (jumping = false), { capture: true, passive: true });
  const jumpSize = new ResizeObserver(() => drawJump());
  jumpSize.observe(byId('content'));
  jumpSize.observe(scroller);
  document.addEventListener('older', (event) => void (scroller.scrollTop += (event as CustomEvent<number>).detail));
  document.addEventListener('grow', onGrow);
  new ResizeObserver(() => document.body.style.setProperty('--gutter', `${(scroller.offsetWidth - scroller.clientWidth) / 2}px`)).observe(scroller);
}
