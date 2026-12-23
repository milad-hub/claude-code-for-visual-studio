import { h } from './dom.ts';
import { languageOf, paint, whenSeen } from './highlight.ts';
import type { CliEvent } from './host.ts';

const maxLines = 400;
const maxChars = 60_000;

export interface Summary { name: string; text: string; path?: string; done?: string }

const planFile = /[\\/]\.claude[^\\/]*[\\/]plans[\\/][^\\/]+\.md$/;
export const isPlanFile = (path?: string): boolean => !!path && planFile.test(path);
const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path;

export function summarize(name: string, input: CliEvent): Summary {
  const text = (key: string): string => (typeof input[key] === 'string' ? input[key] : '');
  switch (name) {
    case 'Bash':
    case 'PowerShell':
      return { name, text: text('description') || text('command') };
    case 'Read': {
      const from = Number(input.offset) || 0;
      const range = from ? ` (line ${from}${input.limit ? `–${from + Number(input.limit) - 1}` : ''})` : '';
      return { name, text: fileName(text('file_path')) + range, path: text('file_path') };
    }
    case 'Edit':
    case 'MultiEdit':
    case 'Write':
    case 'NotebookEdit': {
      const path = text('file_path') || text('notebook_path');
      return { name, text: isPlanFile(path) ? 'plan' : fileName(path), path };
    }
    case 'Agent':
    case 'Task':
      return { name: 'Agent', text: text('description') };
    case 'TodoWrite':
      return { name: 'Update tasks', text: `${input.todos?.length ?? 0} items` };
    case 'AskUserQuestion':
      return { name: '', text: Array.isArray(input.questions) && input.questions.length > 1 ? `${input.questions.length} questions` : (input.questions?.[0]?.question ?? 'Question'), done: 'Answered' };
    case 'EnterPlanMode':
      return { name: '', text: 'Plan mode', done: 'Entered' };
    case 'ExitPlanMode':
      return { name: 'Claude’s plan', text: /^#+\s+(.+)$/m.exec(text('plan'))?.[1] ?? 'Ready for review', done: 'Accepted' };
  }
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name);
  const first = ['pattern', 'query', 'url', 'skill', 'subject', 'description', 'prompt', 'path'].map(text).find(Boolean) ?? '';
  return mcp ? { name: `${mcp[1]} · ${mcp[2]}`, text: first } : { name, text: first };
}

const doing: Record<string, string> = { Read: 'Reading', Edit: 'Editing', MultiEdit: 'Editing', Write: 'Writing', Bash: 'Running', PowerShell: 'Running', Grep: 'Searching for', Glob: 'Finding', WebFetch: 'Fetching', WebSearch: 'Searching for' };

export function activity(name: string, input: CliEvent): string {
  const summary = summarize(name, input);
  return `${doing[name] ?? summary.name} ${summary.text}`.trim();
}

export function answersView(input: CliEvent, answers: Record<string, string>): HTMLElement {
  const more = h('button', { class: 'more-options', click: () => (more.textContent = view.classList.toggle('all') ? 'Hide other options' : 'Show all options') }, 'Show all options');
  const view = h('div', { class: 'answers' });
  for (const question of (input.questions ?? []) as CliEvent[]) {
    let rest = `, ${answers[question.question] ?? ''}, `;
    const options = ((question.options ?? []) as CliEvent[]).toSorted((a, b) => b.label.length - a.label.length);
    const chosen = new Set(options.filter(({ label }) => {
      const found = rest.includes(`, ${label}, `);
      if (found) rest = rest.replace(`, ${label}, `, () => ', ');
      return found;
    }));
    const other = rest.replace(/^[, ]+|[, ]+$/g, '');
    const line = (label: string, on: boolean, about = ''): HTMLElement => h('div', { class: on ? 'answer-line on' : 'answer-line' }, h('i', { class: question.multiSelect ? 'square' : '' }), h('div', {}, h('div', { class: 'option-label' }, label), about && h('div', { class: 'muted' }, about)));
    view.append(h('div', { class: 'answer-title' }, question.question), ...((question.options ?? []) as CliEvent[]).map((option) => line(option.label, chosen.has(option), option.description)), ...(other ? [line(other, true)] : []));
  }
  if (view.querySelector('.answer-line:not(.on)')) view.append(more);
  return view;
}

export function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((part) => (part?.type === 'text' ? part.text : part?.type === 'image' ? '[image]' : '')).filter(Boolean).join('\n');
}

export function block(label: string, text: string): HTMLElement {
  const cut = text.slice(0, maxChars).split('\n');
  const shown = cut.slice(0, maxLines).join('\n');
  const hidden = text.length - shown.length;
  return h('div', { class: 'io' }, h('span', { class: 'io-label' }, label), h('pre', {}, shown, hidden > 0 && h('span', { class: 'muted' }, `\n… ${hidden.toLocaleString()} more characters`)));
}

export interface Hunk { oldStart: number; newStart: number; lines: string[] }

export function hunksOf(name: string, input: CliEvent, result?: CliEvent): Hunk[] {
  if (result?.structuredPatch?.length) return result.structuredPatch;
  const lines = (text: unknown, sign: string): string[] => (typeof text === 'string' && text ? text.replace(/\n$/, '').split('\n').map((l) => sign + l) : []);
  if (name === 'Write') return [{ oldStart: 1, newStart: 1, lines: lines(input.content, '+') }];
  if (name === 'MultiEdit') return (input.edits ?? []).map((e: CliEvent) => ({ oldStart: 0, newStart: 0, lines: [...lines(e.old_string, '-'), ...lines(e.new_string, '+')] }));
  if (name === 'Edit') return [{ oldStart: 0, newStart: 0, lines: [...lines(input.old_string, '-'), ...lines(input.new_string, '+')] }];
  return [];
}

export function changeCount(hunks: Hunk[]): { added: number; removed: number } {
  const all = hunks.flatMap((hunk) => hunk.lines);
  return { added: all.filter((l) => l.startsWith('+')).length, removed: all.filter((l) => l.startsWith('-')).length };
}

export function diff(hunks: Hunk[], path?: string, later = false): HTMLElement {
  const language = languageOf(path);
  const fresh = hunks.length === 1 && hunks[0]!.oldStart <= 1 && hunks[0]!.newStart === 1 && hunks[0]!.lines.every((line) => line[0] === '+');
  const box = h('div', { class: fresh ? 'diff fresh' : 'diff' });
  const lines: HTMLElement[] = [];
  let left = maxLines;
  for (const hunk of hunks) {
    let before = hunk.oldStart;
    let after = hunk.newStart;
    for (const line of hunk.lines.slice(0, left)) {
      const sign = line[0];
      const number = sign === '-' ? before : after;
      if (sign !== '+') before++;
      if (sign !== '-') after++;
      const code = h('span', { class: 'code-line' }, line.slice(1));
      lines.push(code);
      box.append(h('div', { class: sign === '+' ? 'add' : sign === '-' ? 'del' : 'same' }, h('span', { class: 'line-number' }, hunk.oldStart || hunk.newStart ? String(number) : ''), h('span', { class: 'sign' }, sign ?? ' '), code));
    }
    left -= Math.min(left, hunk.lines.length);
  }
  const total = hunks.reduce((sum, hunk) => sum + hunk.lines.length, 0);
  if (total > maxLines) box.append(h('div', { class: 'muted more-lines' }, `… ${total - maxLines} more lines`));
  const colour = (): void => lines.forEach((line) => paint(line, line.textContent, language));
  if (later) whenSeen(box, colour);
  else colour();
  return box;
}
