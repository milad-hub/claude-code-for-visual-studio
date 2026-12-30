import type { Attachment } from './attachments.ts';
import type { ConsultChoice, ConsultOwn, ConsultSettings } from '../host.ts';

export interface ConsultAction { id: string; label: string; about: string }

export const consultActions: readonly ConsultAction[] = [
  { id: 'ask', label: 'Ask', about: 'Any question about your code or idea' },
  { id: 'plan', label: 'Check the plan', about: 'What is missing, what can go wrong, what is simpler' },
  { id: 'review', label: 'Review the code', about: 'Bugs and risks while you work' },
  { id: 'final', label: 'Final review', about: 'Is it ready to commit?' },
  { id: 'cause', label: 'Find the cause', about: 'When Claude is stuck on a problem' },
  { id: 'research', label: 'Research', about: 'Choose a library, an API or a way to do it' },
];

export interface ConsultWish { action: string; text: string; files?: Attachment[] }

const plainWish = 'Get a second opinion on this.';
const command = /^\/consult(?:\s+([\s\S]*))?$/;
const request = /\s*<consult_request id="[^"]*" action="([^"]+)">.*?(?:<\/consult_request>|$)/s;

export const allActions = (own: readonly ConsultOwn[] = []): ConsultAction[] => [
  ...consultActions,
  ...own.map(({ id, name, when, check }) => ({ id, label: name, about: when || check })),
];

export const actionId = (name: string): string =>
  name.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').slice(0, 40).replace(/^-+|-+$/g, '');

export function readWish(typed: string, actions: ConsultAction[]): ConsultWish | null {
  const found = command.exec(typed);
  if (!found) return null;
  const words = (found[1] ?? '').trim();
  const [first = ''] = words.split(/\s/, 1);
  const action = first.toLowerCase();
  return actions.some(({ id }) => id === action) ? { action, text: words.slice(first.length).trim() } : { action: 'ask', text: words };
}

export const wishText = ({ action, text }: ConsultWish): string => ['/consult', action === 'ask' ? '' : action, text].filter(Boolean).join(' ');
export const sentText = (text: string): string => text.replace(/^\/+/, '') || plainWish;

export function withoutRequest(raw: string): string {
  const action = request.exec(raw)?.[1];
  if (!action) return raw;
  const said = raw.replace(request, '').trim();
  const text = said.startsWith(plainWish) ? said.slice(plainWish.length) : said;
  return wishText({ action, text: text.trimEnd() });
}

export const dropRequest = (text: string): string => text.replace(request, '');

export const firstChoice: ConsultChoice = { provider: 'claude' };
export const choiceFor = (settings: ConsultSettings | undefined, action: string): ConsultChoice =>
  settings?.actions?.[action] ?? settings?.choice ?? firstChoice;
