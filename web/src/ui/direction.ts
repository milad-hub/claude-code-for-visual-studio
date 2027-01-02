const letter = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
const names = /`[^`\n]*`|\[@[^\]\n]*\]|https?:\/\/\S+/g;
const enough = 0.4;

export function isRightToLeft(text: string): boolean {
  if (!letter.test(text)) return false;
  const words = text.replace(names, ' ').match(/\p{L}[\p{L}\p{M}]*/gu) ?? [];
  return words.filter((word) => letter.test(word)).length > words.length * enough;
}

function prose(el: HTMLElement): string {
  if (!letter.test(el.textContent)) return '';
  const copy = el.cloneNode(true) as HTMLElement;
  for (const code of copy.querySelectorAll('code, pre, .file-link')) code.replaceWith(' ');
  return copy.textContent;
}

export function direct(el: HTMLElement, text = prose(el)): void {
  if (isRightToLeft(text)) el.dir = 'rtl';
  else el.removeAttribute('dir');
}

export function directParts(parts: DocumentFragment): DocumentFragment {
  for (const part of parts.children) if (!part.matches('pre, .code-frame')) direct(part as HTMLElement);
  return parts;
}
