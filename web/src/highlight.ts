import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/common';

const longest = 40_000;
const done = new Map<string, string>();
const waiting = new WeakMap<Element, () => void>();
const seen = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      seen.unobserve(target);
      waiting.get(target)?.();
    }
  },
  { rootMargin: '400px' },
);

export function whenSeen(el: Element, work: () => void): void {
  waiting.set(el, work);
  seen.observe(el);
}

const others = new Map(['csproj', 'props', 'targets', 'xaml', 'razor', 'cshtml', 'vue'].map((ending) => [ending, 'xml'] as const));

export const languageName = (language: string): string => hljs.getLanguage(language)?.name?.split(',')[0] ?? language;

export const languageOf = (path = ''): string => {
  const ending = path.split(/[\\/]/).pop()!.split('.').pop()!.toLowerCase();
  const language = others.get(ending) ?? ending;
  return hljs.getLanguage(language) ? language : '';
};

export function paint(el: HTMLElement, text: string, language: string): void {
  if (!text || text.length > longest || !hljs.getLanguage(language)) {
    el.textContent = text;
    return;
  }
  const key = `${language}\n${text}`;
  let html = done.get(key);
  if (html === undefined) {
    html = DOMPurify.sanitize(hljs.highlight(text, { language, ignoreIllegals: true }).value, { ALLOWED_TAGS: ['span'], ALLOWED_ATTR: ['class'] });
    if (done.size > 500) done.clear();
    done.set(key, html);
  }
  el.innerHTML = html;
}
