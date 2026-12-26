import { byId, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';

export const notice = byId('notice');

export function showNotice(content: string | Node): void {
  const close = typeof content === 'string' && h('button', { class: 'ghost', label: 'Dismiss', click: () => void (notice.hidden = true) }, icon('close', 14));
  notice.className = typeof content === 'string' ? 'toast' : '';
  notice.replaceChildren(content, ...(close ? [close] : []));
  notice.hidden = false;
  if (!close) notice.scrollIntoView({ block: 'nearest' });
}
