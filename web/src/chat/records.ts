import type { CliEvent } from '../host.ts';
import { withoutRequest } from './consult.ts';
import { wall } from './matches.ts';

const recordsShown = 400;
const fewestShown = 20;
const summaryStart = 'This session is being continued from a previous conversation';
const isPromptRecord = ({ type, message, isCompactSummary }: CliEvent): boolean =>
  type === 'user' &&
  !isCompactSummary &&
  (typeof message?.content === 'string' || (Array.isArray(message?.content) && message.content.every((part: CliEvent) => part.type !== 'tool_result')));

export const isBoundary = (record: CliEvent): boolean => record.type === 'system' && record.subtype === 'compact_boundary';
export const isSummary = (event: CliEvent, text: string): boolean => !!event.isCompactSummary || text.startsWith(summaryStart);
export const isInterruption = (text: string): boolean => /^\[Request interrupted by user/.test(text);

export function olderEnd(records: CliEvent[], end = records.length): number {
  for (let i = end - 1; i > 0; i--) if (isBoundary(records[i]!) || (end - i >= recordsShown && isPromptRecord(records[i]!))) return i;
  return 0;
}

export function shownFrom(records: CliEvent[]): number {
  let from = olderEnd(records);
  while (from && records.length - from < fewestShown) from = olderEnd(records, from);
  return from;
}

export function cleanPrompt(raw: string): string {
  const command = /<command-name>(.*?)<\/command-name>/s.exec(raw)?.[1]?.trim();
  if (command) return `${command} ${/<command-args>(.*?)<\/command-args>/s.exec(raw)?.[1] ?? ''}`.trim();
  return withoutRequest(raw)
    .replace(/<(system-reminder|task-notification|ide_(?:selection|opened_file|diagnostics)|local-command-(?:stdout|stderr|caveat))>.*?<\/\1>/gs, '')
    .trim();
}

export function wordsIn(value: unknown): string {
  if (typeof value === 'string') return value;
  return value && typeof value === 'object' ? Object.values(value).map(wordsIn).filter(Boolean).join(wall) : '';
}

const plain = (markdown: string): string => markdown.replace(/\*\*|`/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');

function partWords(part: CliEvent, result?: CliEvent): string {
  if (part.type === 'text') return plain(part.text ?? '');
  if (part.type === 'thinking') return plain(part.thinking ?? '');
  if (part.type === 'tool_use') return part.name === 'ToolSearch' ? '' : wordsIn(part.input);
  if (part.type !== 'tool_result' || result?.file || result?.structuredPatch) return '';
  return Array.isArray(part.content) ? part.content.map((inner: CliEvent) => partWords(inner)).join(wall) : wordsIn(part.content);
}

export function recordWords(record: CliEvent): string {
  if (record.type === 'system' || record.isCompactSummary) return '';
  const content = record.message?.content ?? record.attachment?.prompt;
  if (typeof content === 'string') return cleanPrompt(content);
  if (!Array.isArray(content)) return '';
  if (record.type === 'user' && isPromptRecord(record)) return content.map((part: CliEvent) => cleanPrompt(part.text ?? '')).join(wall);
  return content.map((part: CliEvent) => partWords(part, record.toolUseResult)).join(wall);
}

export function taskNote(raw: string): { tool: string; summary: string; status: string; report: string } | null {
  if (!/^\s*<task-notification>/.test(raw)) return null;
  const part = (name: string): string => new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(raw)?.[1]?.trim() ?? '';
  return { tool: part('tool-use-id'), summary: part('summary'), status: part('status'), report: /<result>([\s\S]*)<\/result>/.exec(raw)?.[1]?.trim() ?? '' };
}

export function compactLabel(event: CliEvent): { label: string; manual: boolean } {
  const about = event.compact_metadata ?? event.compactMetadata ?? {};
  const tokens = Number(about.pre_tokens ?? about.preTokens) || 0;
  return {
    label: ['Compacted', about.trigger, tokens && `from ${tokens < 1000 ? tokens : `${Math.round(tokens / 1000)}k`} tokens`].filter(Boolean).join(' · '),
    manual: about.trigger === 'manual',
  };
}
