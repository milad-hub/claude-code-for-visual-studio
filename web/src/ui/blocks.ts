import { Marked } from 'marked';

export const marked = new Marked({ gfm: true, breaks: true });

export function finishedLength(text: string): number {
  const blocks = marked.lexer(text);
  const written = blocks.flatMap(({ type }, i) => (type === 'space' ? [] : [i]));
  const reaching = blocks.findIndex(({ type }) => type === 'html' || type === 'def');
  const end = Math.min(written.at(-2) ?? 0, reaching < 0 ? blocks.length : reaching);
  return blocks.slice(0, end).reduce((length, { raw }) => length + raw.length, 0);
}
