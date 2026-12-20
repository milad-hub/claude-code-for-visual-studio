import DOMPurify from 'dompurify';
import { Marked } from 'marked';
import { h } from './dom.ts';
import { icon } from './icons.ts';
import { post } from './host.ts';

const marked = new Marked({ gfm: true });
const allowedLinks = /^(?:https?:|mailto:|file:|[a-z]:[\\/]|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i;

export function renderMarkdown(text: string): DocumentFragment {
  const fragment = DOMPurify.sanitize(marked.parse(text, { async: false }), {
    RETURN_DOM_FRAGMENT: true,
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['img', 'picture', 'video', 'audio', 'source', 'style', 'form', 'input', 'button', 'textarea', 'select'],
    FORBID_ATTR: ['style', 'class', 'id', 'name', 'target'],
    ALLOWED_URI_REGEXP: allowedLinks,
  });
  if (!fragment) return new DocumentFragment();
  for (const link of fragment.querySelectorAll('a')) if (isWebLink(link.getAttribute('href') ?? '')) link.append(icon('external', 12));
  for (const pre of fragment.querySelectorAll('pre')) {
    const copy = h('button', { class: 'ghost copy-code', label: 'Copy code', title: 'Copy code', click: () => copyText(pre.querySelector('code')?.textContent ?? '', copy) }, icon('copy', 14));
    const frame = h('div', { class: 'code-frame' });
    pre.replaceWith(frame);
    frame.append(pre, copy);
  }
  for (const table of fragment.querySelectorAll('table')) {
    const frame = h('div', { class: 'table-frame' });
    table.replaceWith(frame);
    frame.append(table);
  }
  return fragment;
}

export function copyText(text: string, button: HTMLElement): void {
  void navigator.clipboard.writeText(text).then(() => {
    const done = icon('check', 14);
    done.classList.add('swap');
    button.replaceChildren(done);
    setTimeout(() => button.replaceChildren(icon('copy', 14)), 1200);
  });
}

export function openTarget(href: string): void {
  if (isWebLink(href)) {
    post({ kind: 'openLink', url: href });
    return;
  }
  const [, path = '', hashLine, colonLine] = /^(.*?)(?:#L(\d+).*|:(\d+)(?:[:-]\d+)*)?$/.exec(decode(href)) ?? [];
  const line = Number(hashLine ?? colonLine);
  if (path) post({ kind: 'openFile', path: path.replace(/^file:\/\/\/?/i, ''), ...(line ? { line } : {}) });
}

const isWebLink = (href: string): boolean => /^(?:https?|mailto):/i.test(href);

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
