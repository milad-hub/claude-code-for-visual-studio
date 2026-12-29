import type { Picture } from '../ui/picture.ts';
import { dropRequest } from './consult.ts';
import { h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { renderMarkdown, renderOutside } from '../ui/markdown.ts';
import type { CliEvent } from '../host.ts';
import { folded } from './folded.ts';
import { problemParts, type ProblemPart } from './problems.ts';

const maxLines = 400;
const maxChars = 60_000;

export interface Summary {
  name: string;
  text: string;
  path?: string;
  done?: string;
  link?: string;
  code?: boolean;
  about?: string;
  within?: string;
  opens?: boolean;
}

const planFile = /[\\/]\.claude[^\\/]*[\\/]plans[\\/][^\\/]+\.md$/;
export const isPlanFile = (path?: string): boolean => !!path && planFile.test(path);
const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path;

const ownTools: Record<string, (input: CliEvent) => string> = {
  get_errors: () => 'Read the Error List',
  get_debug_state: () => 'Read where the debugger stopped',
  get_debug_values: () => 'Read variables in the debugger',
  build: (input) => (input.rebuild === true ? 'Rebuild' : 'Build'),
  consult: () => 'Second opinion',
};

type Texts = (key: string) => string;
type Describe = (name: string, input: CliEvent, text: Texts) => Summary;

function readRange(input: CliEvent): string {
  const from = Number(input.offset) || 1;
  const count = Number(input.limit) || 0;
  if (count) return `(lines ${from}-${from + count - 1})`;
  return from > 1 ? `(from line ${from})` : '';
}

const shell: Describe = (name, _, text) => ({ name, text: text('description') || text('command') });
const edit: Describe = (name, _, text) => {
  const path = text('file_path') || text('notebook_path');
  return { name, text: isPlanFile(path) ? 'plan' : fileName(path), path };
};
const agent: Describe = (_, __, text) => ({ name: 'Agent', text: text('description') });
const search: Describe = (name, _, text) => ({ name, text: `"${text('pattern')}"`, code: true, within: text('path') || text('glob'), opens: true });

const describers = new Map<string, Describe>(Object.entries({
  Bash: shell,
  PowerShell: shell,
  Read: (name, input, text) => ({ name, text: fileName(text('file_path')), path: text('file_path'), about: readRange(input), done: '' }),
  Edit: edit,
  MultiEdit: edit,
  Write: edit,
  NotebookEdit: edit,
  Agent: agent,
  Task: agent,
  Grep: search,
  Glob: search,
  WebFetch: (_, __, text) => ({ name: 'Web fetch', text: text('url'), link: text('url'), done: 'Fetched', opens: true }),
  WebSearch: (_, __, text) => ({ name: 'Web search', text: text('query'), done: 'Searched', opens: true }),
  TodoWrite: (_, input) => ({ name: 'Update tasks', text: `${input.todos?.length ?? 0} items` }),
  AskUserQuestion: (_, { questions }) => ({ name: '', text: questions?.length > 1 ? `${questions.length} questions` : 'Question', done: 'Answered' }),
  EnterPlanMode: () => ({ name: '', text: 'Plan mode', done: 'Entered' }),
  ExitPlanMode: (_, __, text) => ({ name: 'Claude’s plan', text: /^#+\s+(.+)$/m.exec(text('plan'))?.[1] ?? 'Ready for review', done: 'Accepted' }),
} satisfies Record<string, Describe>));

const usualKeys = ['pattern', 'query', 'url', 'skill', 'subject', 'description', 'prompt', 'path'];
const tellingKey = /^(?:query|pattern|url|text|title|name|path|comment|content|description)$/;

export function summarize(name: string, input: CliEvent, own = true): Summary {
  const text: Texts = (key) => (typeof input[key] === 'string' ? input[key] : '');
  const describe = describers.get(name);
  if (describe) return describe(name, input, text);
  const [, server, tool] = mcpName.exec(name) ?? [];
  if (!server || !tool) return { name, text: usualKeys.map(text).find(Boolean) ?? '' };
  if (own && server === 'visual-studio' && Object.hasOwn(ownTools, tool))
    return { name: 'Visual Studio', text: ownTools[tool]!(input), about: text('project') || text('file') };
  return mcpSummary(server, tool, input);
}

function mcpSummary(server: string, tool: string, input: CliEvent): Summary {
  const title = server.replace(/^plugin_[^_]+_|^claude_ai_/, '').replaceAll('_', ' ');
  const known = Object.entries(input).filter(([, value]) => typeof value === 'number' || (typeof value === 'string' && value));
  const about = known.find(([key]) => tellingKey.test(key)) ?? known.find(([key]) => /id$/i.test(key));
  return {
    name: `${title.charAt(0).toUpperCase()}${title.slice(1)} MCP`,
    text: tool.replaceAll('_', ' ').trim(),
    about: about ? short(String(about[1])) : '',
  };
}

const mcpName = /^mcp__(.+?)__(.+)$/;
export const isMcp = (name: string): boolean => mcpName.test(name);
const short = (text: string): string => (text.length > 40 ? `${text.slice(0, 40).trimEnd()}…` : text);

const doing: Record<string, string> = {
  Read: 'Reading',
  Edit: 'Editing',
  MultiEdit: 'Editing',
  Write: 'Writing',
  Bash: 'Running',
  PowerShell: 'Running',
  Grep: 'Searching for',
  Glob: 'Finding',
  WebFetch: 'Fetching',
  WebSearch: 'Searching for',
};

export function activity(name: string, input: CliEvent): string {
  const summary = summarize(name, input);
  return `${doing[name] ?? summary.name} ${summary.text}`.trim();
}

export function answersView(input: CliEvent, answers: Record<string, string>): HTMLElement {
  const more = h(
    'button',
    { class: 'more-options', click: () => more.replaceChildren(view.classList.toggle('all') ? 'Hide other options' : 'Show all options', icon('down', 11)) },
    'Show all options',
    icon('down', 11),
  );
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
    const line = (label: string, on: boolean, about = ''): HTMLElement =>
      h(
        'div',
        { class: on ? 'answer-line on' : 'answer-line' },
        h('i', { class: question.multiSelect ? 'square' : '' }),
        h('div', {}, h('div', { class: 'option-label' }, label), about && h('div', { class: 'muted' }, about)),
      );
    view.append(
      h('div', { class: 'answer-title' }, question.question),
      ...((question.options ?? []) as CliEvent[]).map((option) => line(option.label, chosen.has(option), option.description)),
      ...(other ? [line('Other', true, other)] : []),
    );
  }
  if (view.querySelector('.answer-line:not(.on)')) view.append(more);
  return view;
}

const pictureTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

function pictureOf({ type, source }: CliEvent): Picture | undefined {
  if (type !== 'image' || source?.type !== 'base64' || !pictureTypes.has(source.media_type)) return;
  return { source: `data:${source.media_type};base64,${source.data}`, title: 'Picture' };
}

export const picturesIn = (content: unknown): Picture[] =>
  Array.isArray(content) ? content.map((part: CliEvent) => pictureOf(part ?? {})).filter((picture) => picture !== undefined) : [];

export function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const said = (part: CliEvent): string => {
    if (part?.type === 'image') return pictureOf(part) ? '' : '[image]';
    return part?.type === 'text' ? part.text : '';
  };
  return content.map(said).filter(Boolean).join('\n');
}

const shownLines = 4;
const longLine = 300;
const maxResult = 2000;
const maxJson = 60_000;

const problemLine = (parts: ProblemPart[]): HTMLElement =>
  h('div', { class: 'result-line' }, ...parts.map(({ text, kind }) => (kind ? h('span', { class: `problem ${kind}` }, text) : text)));

export const isOpinion = (name: string): boolean => name === 'mcp__visual-studio__consult';
const opinion = /<opinion>\n(.*?)\n<\/opinion>/s;
export const opinionView = (output: string): HTMLElement => resultView(opinion.exec(output)?.[1] ?? output, false, renderOutside);

export function resultView(text: string, problems = false, render: (line: string) => DocumentFragment = renderMarkdown): HTMLElement {
  let json = '';
  try {
    if (text.length <= maxJson && /^\s*[[{]/.test(text)) json = JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    json = '';
  }
  const lines = (json || text.slice(0, maxChars).trim() || '(no output)').split('\n').filter((line) => json || line.trim());
  const draw = (line: string): HTMLElement => {
    const parts = problems ? problemParts(line) : null;
    return parts ? problemLine(parts) : h('div', { class: json ? 'result-line code' : 'result-line md' }, json ? line : render(line.trim()));
  };
  const hidden = lines.length > shownLines + 1 ? lines.length - shownLines : 0;
  const box = h('div', { class: 'result-lines' }, ...lines.slice(0, hidden ? shownLines : lines.length).map(draw));
  if (!hidden && !lines.some((line) => line.length > longLine)) return box;
  const rest = (): HTMLElement[] => [
    ...(hidden ? lines.slice(shownLines, maxResult).map(draw) : []),
    ...(lines.length > maxResult ? [h('div', { class: 'fold-rest' }, `${lines.length - maxResult} more lines are not shown`)] : []),
  ];
  box.append(...folded(hidden ? `${hidden} more lines` : 'Show all', rest, () => box.classList.add('all')));
  return box;
}

export function agentView(prompt: string, report?: string): HTMLElement {
  const part = (label: string, text: Node | string): HTMLElement =>
    h('div', { class: 'agent-part' }, h('span', { class: 'io-label' }, label), h('div', { class: 'agent-text' }, text));
  return h(
    'div',
    {},
    part('Prompt', prompt || '(no prompt)'),
    report?.trim() ? part('Report', h('div', { class: 'md' }, renderMarkdown(report.slice(0, maxChars)))) : null,
  );
}

const told = "The user doesn't want to proceed with this tool use. The tool use was rejected. To tell you how to proceed, the user said:\n";

export const fromUser = (text: string): string => told + text;
export const refusalText = (output: string): string => (output.startsWith(told) ? `You said: ${dropRequest(output.slice(told.length))}` : output);

export function block(label: string, text: string): HTMLElement {
  const cut = text.slice(0, maxChars).split('\n');
  const shown = cut.slice(0, maxLines).join('\n');
  const hidden = text.length - shown.length;
  return h(
    'div',
    { class: 'io' },
    h('span', { class: 'io-label' }, label),
    h('pre', {}, shown, hidden > 0 && h('span', { class: 'muted' }, `\n… ${hidden.toLocaleString()} more characters`)),
  );
}
