import { h } from './dom.ts';

const wait = 500;
const gap = 7;

export function startTips(): void {
  const tip = h('div', { class: 'tip', role: 'tooltip' });
  let owner: HTMLElement | null = null;
  let timer = 0;
  const hide = (): void => {
    clearTimeout(timer);
    owner = null;
    tip.remove();
  };
  const show = (): void => {
    if (!owner?.isConnected || !owner.dataset.tip || owner.ariaExpanded === 'true') return;
    tip.replaceChildren(h('div', {}, owner.dataset.tip), ...(owner.dataset.hint ? [h('div', { class: 'muted' }, owner.dataset.hint)] : []));
    tip.classList.toggle('wide', 'wide' in owner.dataset);
    document.body.append(tip);
    const at = owner.getBoundingClientRect();
    const beside = owner.closest('.menu')?.getBoundingClientRect();
    const box = owner.closest('.bar')?.parentElement!.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = tip;
    const left = box ? Math.min(at.left, box.right - width) : (at.left + at.right - width) / 2;
    const above = (box ?? at).top - gap - height;
    const below = at.bottom + gap - 1;
    if (beside && beside.right + gap + width < innerWidth) {
      tip.style.left = `${beside.right + gap}px`;
      tip.style.top = `${Math.max(8, Math.min(at.top, innerHeight - 8 - height))}px`;
      return;
    }
    tip.style.left = `${Math.max(8, Math.min(left, innerWidth - 8 - width))}px`;
    tip.style.top = `${above < 8 || owner.closest('header, #perch') ? below : above}px`;
  };
  const enter = (target: EventTarget | null, focused: boolean): void => {
    const next = (target as Element | null)?.closest?.<HTMLElement>('[data-tip]') ?? null;
    if (next === owner) return;
    hide();
    if (!next || (focused && !next.matches(':focus-visible'))) return;
    owner = next;
    timer = window.setTimeout(show, wait);
  };
  document.addEventListener('mouseover', (event) => enter(event.target, false));
  document.addEventListener('focusin', (event) => enter(event.target, true));
  document.addEventListener('focusout', hide);
  document.documentElement.addEventListener('mouseleave', hide);
  for (const type of ['mousedown', 'keydown', 'wheel']) document.addEventListener(type, hide, { capture: true, passive: true });
}
