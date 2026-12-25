import { byId, calm } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { input, scroller } from './view.ts';

export const nearBottom = (): boolean => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 60;
export const scrollDown = (): void => void (scroller.scrollTop = scroller.scrollHeight);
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

export function startScroll(): void {
  scroller.addEventListener('scroll', () => {
    pinned = nearBottom();
    drawJump();
  });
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
  document.addEventListener('grow', () => pinned && scrollDown());
  new ResizeObserver(() => document.body.style.setProperty('--gutter', `${(scroller.offsetWidth - scroller.clientWidth) / 2}px`)).observe(scroller);
}
