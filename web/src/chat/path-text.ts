export interface Mention { at: number; text: string; path: string; line?: string; to?: string }

const words = /[^\s"'`“”‘’<>|*?,;()[\]{}=…—–]+/gu;
const place = /^((?:[a-z]:(?=[\\/]))?[^:%#]+)(?::(\d+)(?::\d+)?(?:-(\d+))?)?$/i;

export function mentions(text: string): Mention[] {
  const found: Mention[] = [];
  for (const { 0: word, index } of text.matchAll(words)) {
    const written = word.replace(/[.:!]+$/, '');
    const [, path = '', line, to] = place.exec(written) ?? [];
    if (!/[.\\/]/.test(path) || !/\p{L}/u.test(path) || /^[\\/]{2}|[\\/]$/.test(path)) continue;
    found.push({ at: index, text: written, path, ...(line ? { line } : {}), ...(to ? { to } : {}) });
  }
  return found;
}

export const address = (path: string, { line, to }: Mention): string =>
  path.replaceAll('%', '%25') + (line ? `#L${line}${to ? `-L${to}` : ''}` : '');
