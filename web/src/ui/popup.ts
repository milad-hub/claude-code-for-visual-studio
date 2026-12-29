import { h } from './dom.ts';
import { icon } from './icons.ts';

export interface Choice { label: string; keys?: string; off?: string; checked?: boolean; run: () => void }

let close: (() => void) | null = null;

export function popup(x: number, y: number, label: string, groups: Choice[][], closed?: () => void): void {
  close?.();
  const opener = document.activeElement;
  const el = h('div', { class: 'popup', role: 'menu', label });
  const shut = (restore = true): void => {
    if (close !== end) return;
    close = null;
    document.removeEventListener('mousedown', outside, true);
    window.removeEventListener('resize', end);
    window.removeEventListener('blur', end);
    el.remove();
    closed?.();
    if (restore && opener instanceof HTMLElement && opener.isConnected) opener.focus();
  };
  const end = (): void => shut();
  const outside = (event: MouseEvent): void => {
    if (!el.contains(event.target as Node)) shut(false);
  };
  const rows = groups.flatMap((group, index) => {
    if (index) el.append(h('div', { class: 'popup-line', role: 'separator' }));
    return group.map((choice) => {
      const role = choice.checked === undefined ? 'menuitem' : 'menuitemradio';
      const button = h(
        'button',
        { class: 'popup-row', role, title: choice.off, click: () => !choice.off && (shut(), choice.run()) },
        h('span', {}, choice.label),
        choice.keys && h('span', { class: 'popup-keys' }, choice.keys),
        choice.checked && icon('check', 14),
      );
      if (choice.checked !== undefined) button.setAttribute('aria-checked', `${choice.checked}`);
      if (choice.off) button.setAttribute('aria-disabled', 'true');
      button.tabIndex = -1;
      button.addEventListener('mouseenter', () => button.focus());
      el.append(button);
      return button;
    });
  });
  el.addEventListener('mousedown', (event) => event.stopPropagation());
  el.addEventListener('contextmenu', (event) => event.preventDefault());
  el.addEventListener('keydown', (event) => {
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    const next: Record<string, number> = { ArrowDown: (at + 1) % rows.length, ArrowUp: (at <= 0 ? rows.length : at) - 1, Home: 0, End: rows.length - 1 };
    if (event.key in next) rows[next[event.key]!]!.focus();
    else if (event.key === 'Escape' || event.key === 'Tab') shut();
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  document.body.append(el);
  el.style.left = `${Math.max(4, Math.min(x, window.innerWidth - el.offsetWidth - 4))}px`;
  el.style.top = `${Math.max(4, Math.min(y, window.innerHeight - el.offsetHeight - 4))}px`;
  document.addEventListener('mousedown', outside, true);
  window.addEventListener('resize', end);
  window.addEventListener('blur', end);
  close = end;
  rows[0]?.focus({ preventScroll: true });
}

document.addEventListener('contextmenu', (event) => {
  if (close) event.preventDefault();
});
