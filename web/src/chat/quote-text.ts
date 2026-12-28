import { inert } from './attachments.ts';

const earlier = /^(?:(?:>.*\n)+\n)*/;

export const quoted = (text: string): string =>
  inert(text.replace(/\r\n?/g, '\n').trim())
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((line) => `> ${line}`.trimEnd())
    .join('\n');

export function withQuote(quote: string, typed: string): string {
  const at = earlier.exec(typed)![0].length;
  return `${typed.slice(0, at)}${quote}\n\n${typed.slice(at)}`;
}
