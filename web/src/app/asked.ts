import { add, type Attachment, gitText, inert, outputText, ranged, token } from '../chat/attachments.ts';
import { type HostMessage } from '../host.ts';
import { hand } from './deliver.ts';
import { insert } from './draft.ts';
import { showNotice } from './notice.ts';
import { render } from './render.ts';
import { leftRewind } from './requests.ts';
import { attached, state } from './state.ts';

const asked: Extract<HostMessage, { kind: 'code' | 'errors' | 'output' | 'crash' | 'gitAsked' }>[] = [];
const askText = {
  explain: 'Explain this code:',
  fix: 'Find and fix the problem in this code:',
  review: 'Review this code for bugs, risks and parts that are hard to read. Change nothing yet:',
  test: 'Write tests for this code, in the style of the tests this project already has:',
  document: 'Write documentation comments for this code, in the style of this project:',
};

export function takeAsked(): void {
  if (!state.ready || state.restoring) return;
  for (const message of asked.splice(0)) {
    if (state.away) showNotice('Continue the session here first.');
    else if (message.kind === 'crash') ask((own) => crashText(message, own));
    else if (message.kind === 'gitAsked') ask((own) => gitRequest(message, own));
    else if (message.action === 'add') {
      insert(`${askedText(message, attached)}${message.kind === 'errors' && message.items.length > 1 ? '\n' : ' '}`);
      render();
      if (message.kind === 'code' && message.more) showNotice(`${message.more} more selected ${message.more === 1 ? 'item was' : 'items were'} left out.`);
    } else ask((own) => `${request(message)}${askedText(message, own)}`);
  }
}

function ask(write: (files: Attachment[]) => string): void {
  if (!leftRewind()) return;
  const own: Attachment[] = [];
  hand({ text: write(own), files: own });
}

function request(message: Extract<HostMessage, { kind: 'code' | 'errors' | 'output' }>): string {
  if (message.kind === 'output') return 'Explain this output: ';
  if (message.kind === 'code') {
    const { action, prompt } = message;
    if (action === 'add') return '';
    return `${action === 'own' ? prompt : askText[action]} `;
  }
  return message.items.length > 1 ? 'Fix these errors:\n' : 'Fix this error: ';
}

export function onAsked(message: (typeof asked)[number]): void {
  asked.push(message);
  takeAsked();
}

function gitRequest({ action, item }: Extract<HostMessage, { kind: 'gitAsked' }>, files: Attachment[]): string {
  const link = token(add(files, gitText(item)));
  const place = inert(item.detail);
  if (action === 'review') return `Review my uncommitted changes in ${place} for bugs, risks and parts that are hard to read. Change nothing yet: ${link}`;
  const which = item.type === 'staged' ? 'my staged changes' : 'all my uncommitted changes';
  return `Write a commit message for ${which} in ${place}, in the style of the last 10 commits. Do not commit. Put the message in one code block: ${link}`;
}

function crashText({ exception, file, stack, more }: Extract<HostMessage, { kind: 'crash' }>, files: Attachment[]): string {
  const place = file ? ` at ${token(add(files, ranged(file)))}` : '';
  const calls = stack.length ? `\n\nCall stack, newest first:\n${stack.map(inert).join('\n')}${more ? '\nOlder calls were left out.' : ''}` : '';
  return `Why did my program stop with ${exception ? inert(exception) : 'an exception'}${place}?${calls}`;
}

function askedText(message: Exclude<(typeof asked)[number], { kind: 'crash' | 'gitAsked' }>, files: Attachment[]): string {
  const link = (file: Attachment): string => token(add(files, ranged(file)));
  if (message.kind === 'output') return link(outputText(message.pane, message.text, message.cut));
  if (message.kind === 'code') return message.files.map(link).join(' ');
  const lines = message.items.map(({ text, file, missing }) => {
    if (file) return `${inert(text)} ${link(file)}`;
    return missing ? `${inert(text)} (${inert(missing)} is missing)` : inert(text);
  });
  if (message.more) lines.push(`${message.more} more selected rows were left out.`);
  return lines.join('\n');
}
