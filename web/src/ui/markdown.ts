import DOMPurify from 'dompurify';
import { marked } from './blocks.ts';
import { drawDiagram } from './diagram.ts';
import { directParts } from './direction.ts';
import { h } from './dom.ts';
import { languageName, paint, whenSeen } from './highlight.ts';
import { icon } from './icons.ts';
import { insertButton } from './insert-code.ts';
import { post } from '../host.ts';

const allowedLinks = /^(?:https?:|mailto:|file:|[a-z]:[\\/]|[^a-z]|[a-z+.-]+(?:[^a-z+.:-]|$))/i;

function sanitized(text: string): DocumentFragment {
  const fragment = DOMPurify.sanitize(marked.parse(text, { async: false }), {
    RETURN_DOM_FRAGMENT: true,
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['img', 'picture', 'video', 'audio', 'source', 'style', 'form', 'input', 'button', 'textarea', 'select'],
    ALLOW_DATA_ATTR: false,
    FORBID_ATTR: ['style', 'dir', 'id', 'name', 'target'],
    ALLOWED_URI_REGEXP: allowedLinks,
  });
  return fragment ?? new DocumentFragment();
}

export function renderOutside(text: string): DocumentFragment {
  const fragment = sanitized(text);
  for (const el of fragment.querySelectorAll('[class]')) el.removeAttribute('class');
  for (const link of fragment.querySelectorAll('a')) {
    const address = link.getAttribute('href') ?? '';
    link.replaceWith(address && !link.textContent.includes(address) ? `${link.textContent} (${address})` : link.textContent);
  }
  return directParts(fragment);
}

export function renderMarkdown(text: string, later = false): DocumentFragment {
  const fragment = sanitized(text);
  const languages = new Map([...fragment.querySelectorAll('pre > code')].map((code) => [code, /\blanguage-(\S+)/.exec(code.className)?.[1] ?? '']));
  for (const el of fragment.querySelectorAll('[class]')) el.removeAttribute('class');
  for (const link of fragment.querySelectorAll('a')) if (isWebLink(link.getAttribute('href') ?? '')) link.append(icon('external', 12));
  for (const pre of fragment.querySelectorAll('pre')) frameCode(pre, languages.get(pre.querySelector('code')!) ?? '', later);
  for (const table of fragment.querySelectorAll('table')) {
    const frame = h('div', { class: 'table-frame' });
    table.replaceWith(frame);
    frame.append(table);
  }
  return directParts(fragment);
}

function frameCode(pre: HTMLElement, language: string, later: boolean): void {
  const code = pre.querySelector('code');
  if (code && language) {
    const colour = (): void => paint(code, code.textContent, language);
    if (later) whenSeen(code, colour);
    else colour();
  }
  const text = code?.textContent ?? '';
  const copy = h('button', { class: 'ghost copy-code', label: 'Copy code', title: 'Copy code', click: () => copyText(text, copy) }, icon('copy'));
  const frame = h('div', { class: 'code-frame' }, language && h('div', { class: 'code-language' }, languageName(language)));
  pre.replaceWith(frame);
  frame.append(pre, insertButton(() => text), copy);
  if (language.toLowerCase() === 'mermaid') drawDiagram(frame, text);
}

export function copyText(text: string, button: HTMLElement): void {
  void navigator.clipboard.writeText(text).then(() => {
    const done = icon('check');
    done.classList.add('swap');
    button.replaceChildren(done);
    setTimeout(() => button.replaceChildren(icon('copy')), 1200);
  });
}

export function openTarget(href: string): void {
  if (isWebLink(href)) {
    post({ kind: 'openLink', url: href });
    return;
  }
  const [, path = '', hashLine, lastLine, colonLine] = /^(.*?)(?:#L(\d+)(?:-L?(\d+))?.*|:(\d+)(?:[:-]\d+)*)?$/.exec(decode(href)) ?? [];
  const line = Number(hashLine ?? colonLine);
  const to = Number(lastLine);
  if (path) post({ kind: 'openFile', path: path.replace(/^file:\/\/\/?/i, ''), ...(line ? { line } : {}), ...(to ? { to } : {}) });
}

const isWebLink = (href: string): boolean => /^(?:https?|mailto):/i.test(href);

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
