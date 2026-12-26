import type { CliEvent } from '../host.ts';

const recordsShown = 400;
const fewestShown = 20;
const summaryStart = 'This session is being continued from a previous conversation';
const isPromptRecord = ({ type, message, isCompactSummary }: CliEvent): boolean => type === 'user' && !isCompactSummary && (typeof message?.content === 'string' || (Array.isArray(message?.content) && message.content.every((part: CliEvent) => part.type !== 'tool_result')));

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
  return raw
    .replace(/<(system-reminder|ide_selection|ide_opened_file|ide_diagnostics|local-command-stdout|local-command-stderr|local-command-caveat|task-notification)>.*?<\/\1>/gs, '')
    .trim();
}

export function taskNote(raw: string): { tool: string; summary: string; status: string } | null {
  if (!/^\s*<task-notification>/.test(raw)) return null;
  const part = (name: string): string => new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(raw)?.[1]?.trim() ?? '';
  return { tool: part('tool-use-id'), summary: part('summary'), status: part('status') };
}

export function compactLabel(event: CliEvent): { label: string; manual: boolean } {
  const about = event.compact_metadata ?? event.compactMetadata ?? {};
  const tokens = Number(about.pre_tokens ?? about.preTokens) || 0;
  return { label: ['Compacted', about.trigger, tokens && `from ${tokens < 1000 ? tokens : `${Math.round(tokens / 1000)}k`} tokens`].filter(Boolean).join(' · '), manual: about.trigger === 'manual' };
}
