import { type CliEvent, type HostMessage } from '../host.ts';
import { transcript } from './view.ts';

type SameFile = Extract<HostMessage, { kind: 'sameFile' }>;

const waiting = new Map<string, SameFile & { onCard?: boolean }>();
const noted = new Set<string>();

const who = (chat: string): string => (chat ? `“${chat}”` : 'Another chat');

export const onSameFile = (message: SameFile): void => void waiting.set(message.tool, message);

export function warningOnCard(tool: string): string {
  const found = waiting.get(tool);
  if (!found) return '';
  found.onCard = true;
  return `${who(found.chat)} is changing this file too.`;
}

export function noteSameFile(event: CliEvent): void {
  if (event.type !== 'user' || !Array.isArray(event.message?.content)) return;
  for (const part of event.message.content) {
    const found = waiting.get(part.tool_use_id);
    if (!found) continue;
    waiting.delete(part.tool_use_id);
    const text = `${who(found.chat)} is changing ${found.path.split('\\').at(-1)} too.`;
    if (part.is_error || found.onCard || noted.has(text)) continue;
    noted.add(text);
    transcript.note(text);
  }
}

export function forgetSameFiles(): void {
  waiting.clear();
  noted.clear();
}
