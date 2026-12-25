export interface Problems { errors: number; warnings: number; ended?: 'Build failed' | 'Cancelled' }

export type ProblemPart = { text: string; kind?: 'error' | 'warning' };

const readers = /^mcp__visual-studio__(?:get_errors|build)$/;
const counts = /^Error List(?: for .*)?: (\d+) errors?, (\d+) warnings?, \d+ messages?\.$/m;
const row = /^(?:.+?: )?(error|warning|message)(?: \S+)?: /;

export function problemsOf(tool: string, output: string): Problems | null {
  const found = readers.test(tool) && counts.exec(output);
  if (!found) return null;
  const ended = tool.endsWith('build') ? /^The build (failed|was cancelled)/.exec(output)?.[1] : undefined;
  return { errors: Number(found[1]), warnings: Number(found[2]), ...(ended ? { ended: ended === 'failed' ? 'Build failed' : 'Cancelled' } : {}) };
}

export function problemParts(line: string): ProblemPart[] | null {
  const found = row.exec(line);
  if (!found) return null;
  const kind = found[1] as 'error' | 'warning' | 'message';
  if (kind === 'message') return [{ text: line }];
  const end = found[0].length - 2;
  const start = found[0].startsWith(kind) ? 0 : found[0].lastIndexOf(`: ${kind}`) + 2;
  return [{ text: line.slice(0, start) }, { text: line.slice(start, end), kind }, { text: line.slice(end) }].filter((part) => part.text);
}
