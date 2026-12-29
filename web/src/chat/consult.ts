import type { ConsultChoice, ConsultSettings } from '../host.ts';

export const consultActions = [
  { id: 'ask', label: 'Ask', about: 'Any question about your code or idea', hint: 'What do you want to know?' },
  { id: 'plan', label: 'Check the plan', about: 'What is missing, what can go wrong, what is simpler', hint: 'Which plan? Empty means the current one.' },
  { id: 'review', label: 'Review the code', about: 'Bugs and risks while you work', hint: 'Which code? Empty means the current changes.' },
  { id: 'final', label: 'Final review', about: 'Is it ready to commit?', hint: 'What was the task? Empty means the task of this chat.' },
  { id: 'cause', label: 'Find the cause', about: 'When Claude is stuck on a problem', hint: 'Which problem? Empty means the current one.' },
  { id: 'research', label: 'Research', about: 'Choose a library, an API or a way to do it', hint: 'What should it look up?' },
] as const;

export type ConsultAction = (typeof consultActions)[number]['id'];
export interface ConsultWish { action: ConsultAction; text: string }

const plainWish = 'Get a second opinion on this.';
const command = /^\/consult(?:\s+([\s\S]*))?$/;
const request = /\s*<consult_request id="[^"]*" action="(\w+)">.*?(?:<\/consult_request>|$)/s;

const isAction = (word: string): word is ConsultAction => consultActions.some(({ id }) => id === word);
export const actionLabel = (action: string): string => consultActions.find(({ id }) => id === action)?.label ?? 'Ask';

export function readWish(typed: string): ConsultWish | null {
  const found = command.exec(typed);
  if (!found) return null;
  const words = (found[1] ?? '').trim();
  const [first = ''] = words.split(/\s/, 1);
  const action = first.toLowerCase();
  return isAction(action) ? { action, text: words.slice(first.length).trim() } : { action: 'ask', text: words };
}

export const wishText = ({ action, text }: ConsultWish): string => ['/consult', action === 'ask' ? '' : action, text].filter(Boolean).join(' ');
export const sentText = (text: string): string => text.replace(/^\/+/, '') || plainWish;

export function withoutRequest(raw: string): string {
  const action = request.exec(raw)?.[1];
  if (!action) return raw;
  const said = raw.replace(request, '').trim();
  const text = said.startsWith(plainWish) ? said.slice(plainWish.length) : said;
  return isAction(action) ? wishText({ action, text: text.trimEnd() }) : text;
}

export const dropRequest = (text: string): string => text.replace(request, '');

export const firstChoice: ConsultChoice = { provider: 'claude' };
export const choiceFor = (settings: ConsultSettings | undefined, action: ConsultAction): ConsultChoice =>
  settings?.actions?.[action] ?? settings?.choice ?? firstChoice;
