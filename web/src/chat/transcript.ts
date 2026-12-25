import { isBookmarked, toggleBookmark } from './bookmarks.ts';
import { calm, h, spanText, timeText, type Child } from '../ui/dom.ts';
import { fromCli, isPicture, pieces, token, typedText, type Attachment, type Embedded } from './attachments.ts';
import type { CliEvent } from '../host.ts';
import { icon } from '../ui/icons.ts';
import { copyText, openTarget, renderMarkdown } from '../ui/markdown.ts';
import { backgroundId, commandBox, exitCode } from './command.ts';
import { openTask, type Task } from '../panels/tasks.ts';
import { changeCount, diff, folderOf, hunksOf, relativePath } from './diff.ts';
import { type Problems, problemsOf } from './problems.ts';
import { activity, agentView, answersView, block, isMcp, isPlanFile, resultText, resultView, summarize, type Summary } from './tools.ts';

const wideWidth = 800;
const recordsShown = 400;
const fewestShown = 20;
const longestUpdate = 400;
const summaryStart = 'This session is being continued from a previous conversation';

const isBoundary = (record: CliEvent): boolean => record.type === 'system' && record.subtype === 'compact_boundary';
const isPromptRecord = ({ type, message, isCompactSummary }: CliEvent): boolean => type === 'user' && !isCompactSummary && (typeof message?.content === 'string' || (Array.isArray(message?.content) && message.content.every((part: CliEvent) => part.type !== 'tool_result')));
const dayText = (time: number): string => new Date(time).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', ...(new Date(time).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
const divider = (label: Child): HTMLElement => h('div', { class: 'divider' }, h('i', {}), label, h('i', {}));

function olderEnd(records: CliEvent[], end: number): number {
  for (let i = end - 1; i > 0; i--) if (isBoundary(records[i]!) || (end - i >= recordsShown && isPromptRecord(records[i]!))) return i;
  return 0;
}

interface ToolRow { el: HTMLElement; head: HTMLButtonElement; count: HTMLElement; detail: HTMLElement; name: string; input: CliEvent; output?: string; result?: CliEvent; doing?: string; live: HTMLElement; action: HTMLButtonElement; writing?: number; task?: Task }
export interface Prompt { id: string; text: string; files: Attachment[]; el: HTMLElement; first: boolean; line?: HTMLElement; dayBefore: number }
export interface Turn { prompt: string; next?: string; others: boolean }
interface TextRow { el: HTMLElement; text: string; id: string }
interface Stream { kind: string; text: string; row?: TextRow; step?: HTMLElement; started: number; tool?: string }

const longestOpenDiff = 60;
const written: Record<string, string> = { Bash: 'command', PowerShell: 'command', Write: 'file', Edit: 'edit', MultiEdit: 'edits', NotebookEdit: 'edit', Agent: 'prompt', Task: 'prompt' };
const isCommand = (row: ToolRow): boolean => row.name === 'Bash' || row.name === 'PowerShell';
const changedFile = (row: ToolRow): boolean => row.el.classList.contains('done') && !isPlanFile(row.input.file_path) && hunksOf(row.name, row.input, row.result).length > 0;
const hiddenTools = new Set(['ToolSearch']);
const refusals = /^The user (?:said no|doesn't want to)/;
const interruptions = /^\[Request interrupted by user/;

const problemCount = ({ errors, warnings, ended }: Problems): HTMLElement[] => {
  const some = (count: number, kind: 'error' | 'warning'): HTMLElement | null => (count ? h('span', { class: `problem ${kind}` }, `${count} ${kind}${count === 1 ? '' : 's'}`) : null);
  const found = [ended && !(ended === 'Build failed' && errors) ? h('span', {}, ended) : null, some(errors, 'error'), some(warnings, 'warning')].filter((part) => part !== null);
  return found.length ? found : [h('span', {}, 'No errors')];
};

export class Transcript {
  readonly el = h('div', { class: 'transcript' });
  private turn: HTMLElement | null = null;
  private body: HTMLElement | null = null;
  private prompts: Prompt[] = [];
  private tools = new Map<string, ToolRow>();
  private streams = new Map<number, Stream>();
  private lastText: TextRow | null = null;
  lastFailure = '';
  private streamMessage = '';
  private redraw = 0;
  private dirty = new Set<Stream>();
  private loading = false;
  private wide = false;
  private older: CliEvent[] = [];
  private day = 0;
  private top: { day: number; line?: HTMLElement } = { day: 0 };
  private compact: { line: HTMLElement; manual: boolean } | null = null;

  constructor(
    private readonly session: () => { id: string; title: string },
    private readonly rewind: (prompt: Prompt) => void,
    private readonly folder: () => string,
    private readonly toBackground: (tool: string) => void,
    private readonly review: (turn: Turn, line: HTMLElement) => void,
  ) {
    new ResizeObserver(() => {
      const wide = this.el.clientWidth >= wideWidth;
      if (!this.el.clientWidth || wide === this.wide) return;
      this.wide = wide;
      for (const row of this.tools.values()) if (row.el.classList.contains('open') && row.detail.querySelector('.diff')) this.fill(row);
    }).observe(this.el);
  }

  get rewindable(): Prompt[] {
    return this.prompts.filter((p) => p.id);
  }

  get edited(): boolean {
    return [...this.tools.values()].some(changedFile);
  }

  get hasOlder(): boolean {
    return this.older.length > 0;
  }

  get empty(): boolean {
    return !this.el.firstChild;
  }

  clear(): void {
    cancelAnimationFrame(this.redraw);
    this.redraw = 0;
    this.dirty.clear();
    this.el.replaceChildren();
    this.prompts = [];
    this.turn = this.body = null;
    this.tools.clear();
    this.streams.clear();
    this.lastText = null;
    this.older = [];
    this.day = 0;
    this.top = { day: 0 };
    this.compact = null;
  }

  private startDay(time: number): HTMLElement | undefined {
    const day = new Date(time).setHours(0, 0, 0, 0);
    if (!day || day === this.day) return;
    const line = this.day || day !== new Date().setHours(0, 0, 0, 0) ? this.split(divider(h('span', {}, dayText(day)))) : undefined;
    if (!this.day) this.top = { day, line };
    this.day = day;
    return line;
  }

  private split(line: HTMLElement): HTMLElement {
    this.closeTurn();
    this.turn = this.body = null;
    this.el.append(line);
    return line;
  }

  addUser(text: string, files: Attachment[] = [], id = '', measure = true, time = Date.now()): void {
    this.closeTurn();
    const dayBefore = this.day;
    const line = this.startDay(time);
    const content = h('div', { class: 'bubble-text' }, ...pieces(text, files).map((part) => (typeof part === 'string' ? part : fileLink(part))));
    const pictures = files.filter(isPicture);
    const toggle = h('button', { class: 'ghost bubble-toggle', label: 'Show the whole message', click: () => bubble.classList.toggle('open') }, icon('down'));
    const bubble = h(
      'div',
      { class: /^\/[\w:-]+(?:\s|$)/.test(text) ? 'bubble command' : 'bubble' },
      pictures.length > 0 && h('div', { class: 'bubble-images' }, ...pictures.map((file) => picture(file))),
      text.length > 0 && content,
      toggle,
    );
    const back = h('button', { class: 'ghost bubble-rewind', label: 'Rewind to before this message', title: 'Rewind to before this message', click: () => this.rewind(prompt) }, icon('rewind'));
    back.hidden = !id;
    this.body = h('div', { class: 'turn-body' });
    this.turn = h('section', { class: 'turn' }, h('div', { class: 'bubble-row' }, back, bubble), this.body);
    if (id) this.turn.dataset.prompt = id;
    if (!this.loading) this.turn.classList.add('enter');
    const prompt: Prompt = { id, text, files, el: this.turn, first: !this.prompts.length && !this.older.length, line, dayBefore };
    this.prompts.push(prompt);
    this.el.append(this.turn);
    if (measure) markLong(bubble);
  }

  cut(prompt: Prompt): void {
    const from = this.prompts.indexOf(prompt);
    if (from < 0) return;
    while (prompt.el.nextSibling) prompt.el.nextSibling.remove();
    prompt.el.remove();
    prompt.line?.remove();
    this.day = prompt.dayBefore;
    this.prompts.length = from;
    this.turn = this.body = this.lastText = null;
  }

  retract(ids: unknown, restarted = false): void {
    if (restarted) {
      for (const open of this.streams.values()) this.drop(open.row?.el ?? open.step ?? this.tools.get(open.tool ?? '')?.el);
      this.streams.clear();
      this.dirty.clear();
    }
    if (!Array.isArray(ids)) return;
    for (const el of this.el.querySelectorAll<HTMLElement>('[data-id]')) if (ids.includes(el.dataset.id)) this.drop(el);
  }

  private drop(el: HTMLElement | undefined): void {
    if (this.lastText?.el === el) this.lastText = null;
    for (const [id, tool] of this.tools) if (tool.el === el) this.tools.delete(id);
    el?.remove();
  }

  private compacted(event: CliEvent = {}): void {
    this.prompts.forEach(noRewind);
    if (event.timestamp) this.startDay(Date.parse(event.timestamp));
    const about = event.compact_metadata ?? event.compactMetadata ?? {};
    const tokens = Number(about.pre_tokens ?? about.preTokens) || 0;
    const label = ['Compacted', about.trigger, tokens && `from ${tokens < 1000 ? tokens : `${Math.round(tokens / 1000)}k`} tokens`].filter(Boolean).join(' · ');
    this.compact = { line: this.split(divider(h('span', {}, label))), manual: about.trigger === 'manual' };
  }

  private compactSummary(text: string): void {
    if (!this.compact) this.compacted();
    const { line } = this.compact!;
    const label = line.querySelector('span');
    if (!label || !text.trim()) return;
    const box = h('div', { class: 'compact-summary md' });
    box.hidden = true;
    const button = h('button', { click: () => {
      if (!box.firstChild) box.append(renderMarkdown(text));
      box.hidden = !box.hidden;
      button.ariaExpanded = String(!box.hidden);
    } }, label.textContent, icon('right', 11));
    button.ariaExpanded = 'false';
    label.replaceWith(button);
    line.after(box);
  }

  load(records: CliEvent[]): void {
    this.clear();
    let from = olderEnd(records, records.length);
    while (from && records.length - from < fewestShown) from = olderEnd(records, from);
    this.older = records.slice(0, from);
    this.read(records.slice(from));
    this.offerOlder();
  }

  private offerOlder(): void {
    if (this.older.length) this.el.prepend(h('button', { class: 'older', click: () => this.showOlder() }, 'Show older messages'));
  }

  showOlder(): void {
    if (!this.older.length) return;
    this.el.querySelector('.older')?.remove();
    const height = this.el.offsetHeight;
    const kept = { nodes: [...this.el.childNodes], prompts: this.prompts, tools: this.tools, turn: this.turn, body: this.body, lastText: this.lastText, streams: this.streams, day: this.day, top: this.top, compact: this.compact };
    const from = olderEnd(this.older, this.older.length);
    const records = this.older.slice(from);
    this.older = this.older.slice(0, from);
    this.el.replaceChildren();
    this.prompts = [];
    this.tools = new Map();
    this.streams = new Map();
    this.turn = this.body = this.lastText = this.compact = null;
    this.day = 0;
    this.top = { day: 0 };
    this.read(records);
    if (kept.compact) this.prompts.forEach(noRewind);
    if (this.day && this.day === kept.top.day) kept.top.line?.remove();
    else if (this.day && kept.top.day && !kept.top.line) this.el.append(divider(h('span', {}, dayText(kept.top.day))));
    this.el.append(...kept.nodes.filter((node) => node !== kept.top.line || this.day !== kept.top.day));
    if (!this.top.day) this.top = kept.top;
    this.prompts.push(...kept.prompts);
    for (const [id, row] of kept.tools) this.tools.set(id, row);
    this.turn = kept.turn;
    this.body = kept.body;
    this.lastText = kept.lastText;
    this.streams = kept.streams;
    this.compact = kept.compact;
    this.day = kept.day;
    this.offerOlder();
    this.el.dispatchEvent(new CustomEvent('older', { bubbles: true, detail: this.el.offsetHeight - height }));
  }

  private read(records: CliEvent[]): void {
    this.loading = true;
    for (const record of records) {
      if (record.type === 'assistant') this.assistant(record);
      else if (isBoundary(record)) this.compacted(record);
      else if (record.type !== 'system') this.historyUser(record);
    }
    this.closeTurn();
    this.loading = false;
    const long = [...this.el.querySelectorAll<HTMLElement>('.bubble')].filter(isLong);
    long.forEach((bubble) => bubble.classList.add('long'));
  }

  handle(event: CliEvent): void {
    if (event.parent_tool_use_id) {
      const used = event.type === 'assistant' && (event.message?.content as CliEvent[] | undefined)?.findLast((part) => part.type === 'tool_use');
      if (used) this.busyWith(event.parent_tool_use_id, activity(used.name, used.input ?? {}));
      return;
    }
    if (event.type === 'stream_event') this.stream(event.event);
    else if (event.type === 'assistant') this.assistant(event);
    else if (event.type === 'user') {
      const text = resultText(event.message?.content);
      if (event.isCompactSummary || text.startsWith(summaryStart)) this.compactSummary(text);
      else this.results(event);
    } else if (isBoundary(event)) this.compacted(event);
  }

  busyWith(tool: string, doing: string): void {
    const row = this.tools.get(tool);
    if (!row || (row.doing ?? '') === doing) return;
    row.doing = doing;
    this.describe(row);
  }

  inputOf(tool: string): CliEvent | undefined {
    return this.tools.get(tool)?.input;
  }

  learn(tool: string, input: CliEvent): void {
    const row = this.tools.get(tool);
    if (!row) return;
    row.input = { ...row.input, ...input };
    this.describe(row);
  }

  finish(time = Date.now()): void {
    this.flush();
    for (const open of this.streams.values()) open.step?.replaceWith(this.thinkingRow('Thought', open.text, false));
    this.streams.clear();
    for (const tool of this.tools.values()) {
      if (tool.output !== undefined || !tool.el.classList.contains('running')) continue;
      tool.el.classList.remove('running');
      tool.writing = undefined;
      tool.live.replaceChildren();
      this.describe(tool);
    }
    this.closeTurn(time);
  }

  note(text: string, error = false): void {
    this.place(h('div', { class: error ? 'note error' : 'note' }, text));
  }

  failure(text: string): void {
    const [, what, rest] = /^([^:\n]{1,60})(: [\s\S]+)$/.exec(text) ?? [];
    this.lastFailure = text;
    this.place(h('div', { class: 'step failed failure' }, what ? h('strong', {}, what) : text, rest));
  }

  aside(text: string): void {
    this.place(h('div', { class: 'note aside' }, text));
  }

  taskChanged(task: Task): void {
    const row = this.tools.get(task.tool);
    if (!row) return;
    row.task = task;
    if (task.background || task.status !== 'running') row.live.replaceChildren();
    this.markBackground(row);
    this.describe(row);
  }

  offerBackground(): void {
    for (const row of this.tools.values()) row.action.disabled = false;
  }

  liveOutput(tool: string, text: string): void {
    const row = this.tools.get(tool);
    if (!row || row.output !== undefined || !text.trim()) return;
    row.live.replaceChildren(...text.trimEnd().split('\n').slice(-5).map((line) => h('div', { class: 'output-line' }, line || ' ')));
    this.el.dispatchEvent(new Event('grow', { bubbles: true }));
  }

  taskEnded(title: string, status: string, agent = false, about = ''): void {
    const names: Record<string, string> = { completed: 'Finished', failed: 'Failed', killed: 'Stopped', stopped: 'Stopped' };
    this.place(h('div', { class: 'step-notice', title: about }, icon('info', 13), h('span', { class: 'step-title' }, h('b', {}, agent ? 'Agent' : 'Command'), ` “${title}”`), h('span', { class: status === 'failed' ? 'count bad' : 'count' }, names[status] ?? 'Finished')));
  }

  private historyTask(raw: string): boolean {
    if (!/^\s*<task-notification>/.test(raw)) return false;
    const part = (name: string): string => new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(raw)?.[1]?.trim() ?? '';
    const row = this.tools.get(part('tool-use-id'));
    const summary = part('summary');
    const status = part('status');
    const title = String(row?.input.description || /"(.+)"/s.exec(summary)?.[1] || summary);
    if (row?.result?.backgroundTaskId) row.el.classList.add(status === 'completed' ? 'done' : status === 'failed' ? 'failed' : 'stopped');
    if (title) this.taskEnded(title, status, row?.name === 'Agent' || row?.name === 'Task', summary);
    return true;
  }

  private markBackground(row: ToolRow): void {
    if (row.output === undefined || !row.result?.backgroundTaskId) return;
    const status = row.task?.status;
    row.el.classList.toggle('background', status === 'running');
    row.el.classList.toggle('done', status === 'completed');
    row.el.classList.toggle('failed', status === 'failed');
    row.el.classList.toggle('stopped', status === 'stopped');
  }

  idle(): void {
    for (const [id, row] of this.tools) {
      row.task = undefined;
      if (row.output === undefined) row.live.replaceChildren();
      this.markBackground(row);
      this.busyWith(id, '');
      if (row.action.hidden === false || row.result?.backgroundTaskId) this.describe(row);
    }
  }

  private interrupted(): void {
    this.place(h('div', { class: 'note step hollow' }, 'Interrupted'));
  }

  asText(): string {
    while (this.older.length) this.showOlder();
    return [...this.el.querySelectorAll<HTMLElement>('.bubble-text, .answer')]
      .map((el) => (el.classList.contains('bubble-text') ? `## You\n\n${el.textContent}` : `## Answer\n\n${el.dataset.source ?? ''}`))
      .join('\n\n');
  }

  reveal(id: string): boolean {
    const find = (): HTMLElement | undefined => [...this.el.querySelectorAll<HTMLElement>('.answer')].find((el) => el.dataset.id === id);
    let target = find();
    while (!target && this.older.length) {
      this.showOlder();
      target = find();
    }
    target?.scrollIntoView({ block: 'center' });
    if (!calm()) target?.animate([{ background: 'var(--selected)' }, { background: 'transparent' }], 1400);
    return !!target;
  }

  private historyUser(record: CliEvent): void {
    const content = record.message?.content ?? record.attachment?.prompt;
    if (record.isCompactSummary) return this.compactSummary(resultText(content));
    if (Array.isArray(content) && content.some((part) => part.type === 'tool_result')) {
      this.results(record);
      return;
    }
    const parts: CliEvent[] = typeof content === 'string' ? [{ type: 'text', text: content }] : (content ?? []);
    const blocks = parts.filter((p) => p.type === 'text').map((p) => p.text as string);
    const raw = typedText(blocks);
    if (interruptions.test(raw)) {
      this.interrupted();
      return;
    }
    if (this.historyTask(raw)) return;
    const embedded = parts.filter((p) => (p.type === 'image' || p.type === 'document') && p.source?.type === 'base64').map((p) => ({ mediaType: p.source.media_type, data: p.source.data }));
    const { text, files } = fromCli(cleanPrompt(raw), embedded);
    if (!text && !files.length) return;
    this.addUser(text, files, record.uuid ?? '', false, Date.parse(record.timestamp) || 0);
    if (!this.compact?.manual || !/^\/compact\b/.test(text) || (this.compact.line.nextElementSibling?.matches('.compact-summary') ? this.compact.line.nextElementSibling : this.compact.line).nextElementSibling !== this.turn) return;
    noRewind(this.prompts.at(-1)!);
    this.compact.line.before(this.turn!);
    this.turn = this.body = null;
  }

  private results(event: CliEvent): void {
    const content = event.message?.content;
    if (!Array.isArray(content)) return;
    for (const part of content) {
      if (part.type === 'text' && interruptions.test(part.text)) this.interrupted();
      if (part.type !== 'tool_result') continue;
      const row = this.tools.get(part.tool_use_id);
      if (!row) continue;
      row.output = resultText(part.content).replace(/^<tool_use_error>([\s\S]*)<\/tool_use_error>$/, '$1');
      row.writing = undefined;
      row.live.replaceChildren();
      row.result = event.tool_use_result ?? event.toolUseResult;
      if (isMcp(row.name)) row.live.replaceChildren(resultView(row.output, !!problemsOf(row.name, row.output)));
      row.doing = '';
      row.el.classList.remove('running');
      const stopped = part.is_error && refusals.test(row.output);
      row.el.classList.add(stopped ? 'stopped' : part.is_error ? 'failed' : 'done');
      if (isCommand(row) && (row.el.classList.contains('failed') || row.result?.backgroundTaskId || (!part.is_error && backgroundId(row.output)))) row.el.classList.add('open');
      if (row.result?.backgroundTaskId) this.markBackground(row);
      if (!this.loading) row.el.classList.add('landed');
      const changed = part.is_error ? 0 : hunksOf(row.name, row.input, row.result).reduce((sum, hunk) => sum + hunk.lines.length, 0);
      if ((changed && changed <= longestOpenDiff && !isPlanFile(row.input.file_path)) || row.result?.answers) row.el.classList.add('open');
      this.describe(row);
    }
  }

  private assistant(event: CliEvent): void {
    this.retract(event.supersedes);
    const id: string = event.uuid ?? event.message?.id ?? '';
    const time = event.timestamp ? Date.parse(event.timestamp) : undefined;
    const failed = !!(event.error || event.isApiErrorMessage);
    for (const part of event.message?.content ?? []) {
      if (part.type === 'text' && failed) this.failure(part.text);
      else if (part.type === 'text') this.completeText(part.text, id, time);
      else if (part.type === 'tool_use') {
        this.tool(part.id, part.name, part.input ?? {});
        const row = this.tools.get(part.id);
        if (row) row.el.dataset.id = id;
      } else if (part.type === 'thinking') {
        for (const row of this.completeThinking(part.thinking, event.thinkingDurationMs, event.thinkingDisplay)) row.dataset.id = id;
      }
    }
  }

  private completeText(text: string, id: string, time?: number): void {
    const open = [...this.streams.entries()].find(([, s]) => s.kind === 'text');
    if (open) {
      this.streams.delete(open[0]);
      this.dirty.delete(open[1]);
    }
    if (!text.trim()) return;
    const row = open?.[1].row ?? this.textRow();
    row.text = text;
    row.id = id;
    row.el.dataset.id = id;
    if (time) row.el.dataset.time = String(time);
    draw(row, this.loading);
  }

  private completeThinking(text: string, ms?: number, display?: string): HTMLElement[] {
    const open = [...this.streams.entries()].find(([, s]) => s.kind === 'thinking');
    const thought = text || open?.[1].text || '';
    if (!open && !thought && !ms) return [];
    if (open) this.streams.delete(open[0]);
    const span = ms || (open && Date.now() - open[1].started);
    const update = !!thought && (display ? display === 'updates' : thought.length <= longestUpdate);
    const row = this.thinkingRow(span ? `Thought for ${spanText(Math.max(1000, Math.round(span / 1000) * 1000))}` : 'Thought', update ? '' : thought, !open);
    open?.[1].step?.replaceWith(row);
    if (!update) return [row];
    const note = h('div', { class: 'step update md' }, renderMarkdown(thought));
    (note.lastElementChild ?? note).append(h('span', { class: 'muted' }, ' · summary'));
    row.after(note);
    return [row, note];
  }

  private stream(event: CliEvent): void {
    if (event.type === 'message_start') {
      this.streamMessage = event.message?.id ?? '';
      this.streams.clear();
    } else if (event.type === 'content_block_start') {
      const started: Stream = { kind: event.content_block.type, text: '', started: Date.now() };
      if (started.kind === 'text') started.row = this.textRow();
      if (started.kind === 'thinking') started.step = this.thinkingRow('Thinking…', '');
      if (started.kind === 'tool_use') {
        started.tool = event.content_block.id;
        this.tool(event.content_block.id, event.content_block.name, {});
        const row = this.tools.get(started.tool!);
        if (row && written[row.name]) {
          row.writing = 1;
          this.describe(row);
        }
      }
      this.streams.set(event.index, started);
    } else if (event.type === 'content_block_delta') {
      const open = this.streams.get(event.index);
      if (!open) return;
      if (event.delta.type === 'input_json_delta') {
        const row = this.tools.get(open.tool ?? '');
        const lines = `${open.text}${event.delta.partial_json}`.match(/(?<!\\)(?:\\\\)*\\n/g)?.length ?? 0;
        open.text = /\\+$/.exec(event.delta.partial_json)?.[0] ?? '';
        if (row?.writing && lines) {
          row.writing += lines;
          this.describe(row);
        }
        return;
      }
      open.text += event.delta.text ?? event.delta.thinking ?? '';
      if (open.row) {
        this.dirty.add(open);
        this.redraw ||= requestAnimationFrame(() => setTimeout(() => this.flush(), 60));
      }
    }
  }

  private flush(): void {
    this.redraw = 0;
    for (const open of this.dirty) {
      open.row!.text = open.text;
      draw(open.row!);
    }
    this.dirty.clear();
    this.el.dispatchEvent(new Event('grow', { bubbles: true }));
  }

  private textRow(): TextRow {
    const row: TextRow = { el: h('div', { class: 'answer md' }), text: '', id: this.streamMessage };
    this.place(row.el);
    this.lastText = row;
    return row;
  }

  private thinkingRow(label: string, text: string, place = true): HTMLElement {
    const detail = h('div', { class: 'detail thinking-text' });
    const row = h('div', { class: 'step thinking' });
    const head = h('button', { class: 'step-head', click: () => row.classList.toggle('open') }, h('span', {}, label));
    head.disabled = !text;
    if (text) detail.append(renderMarkdown(text));
    row.append(head, detail);
    if (place) this.place(row);
    return row;
  }

  private tool(id: string, name: string, input: CliEvent): void {
    if (hiddenTools.has(name)) return;
    let row = this.tools.get(id);
    if (!row) {
      const el = h('div', { class: name === 'AskUserQuestion' ? 'step tool running asks' : 'step tool running' });
      const count = h('span', { class: 'count' });
      const head = h('button', { class: 'step-head' });
      const detail = h('div', { class: 'detail' });
      const live = h('div', { class: 'step-live' });
      const action = h('button', { class: 'step-action', click: () => ((action.disabled = true), this.toBackground(id)) }, 'Run in background');
      action.hidden = true;
      row = { el, head, count, detail, name, input, live, action };
      const created = row;
      head.addEventListener('click', () => {
        if (created.output !== undefined && created.name === 'Read' && el.classList.contains('done')) return;
        if (el.classList.toggle('open')) this.fill(created);
      });
      el.append(head, action, detail, live);
      this.tools.set(id, row);
      this.place(el);
    }
    row.input = input;
    row.writing = undefined;
    this.describe(row);
  }

  private about(summary: Summary): Child[] {
    const root = this.folder();
    const within = summary.within && relativePath(summary.within, root);
    const folder = summary.path && folderOf(summary.path, root);
    return [summary.about && h('span', { class: 'about' }, summary.about), within && h('span', { class: 'about' }, `(in ${within})`), folder && h('span', { class: 'folder' }, folder)];
  }

  private describe(row: ToolRow): void {
    const summary = summarize(row.name, row.input);
    const target = summary.link ?? summary.path;
    const waiting = row.writing !== undefined;
    row.el.classList.toggle('writing', waiting);
    row.action.hidden = !(row.task?.type === 'local_bash' && row.task.status === 'running' && !row.task.background && row.output === undefined);
    const label = waiting
      ? h('strong', {}, `Writing the ${written[row.name]}…`)
      : target
      ? h('a', { class: 'file', title: target, click: (event) => (event.stopPropagation(), event.preventDefault(), openTarget(target)) }, summary.text)
      : h(summary.code ? 'code' : 'strong', {}, summary.text);
    const agent = summary.name === 'Agent';
    const mcp = isMcp(row.name);
    row.head.replaceChildren(h('span', { class: 'step-title' }, summary.name && h('span', { class: 'tool-name' }, summary.name, mcp && ' ·'), ' ', label, ...(waiting ? [] : this.about(summary)), agent && !waiting && icon('right', 12)), row.count);
    const hunks = hunksOf(row.name, row.input, row.result);
    const parts: (string | Node)[] = [];
    const code = row.output === undefined || !row.el.classList.contains('failed') ? undefined : exitCode(row.output);
    if (waiting) {
      row.count.replaceChildren(row.writing! > 1 ? `${row.writing} lines so far` : '');
      return;
    }
    if (row.doing) parts.push(h('span', { class: 'doing' }, row.doing));
    else if (row.el.classList.contains('failed')) parts.push(h('span', { class: 'badge bad' }, code ? `Exit code ${code}` : 'Failed'));
    else if (row.el.classList.contains('background')) parts.push(h('span', { class: 'badge' }, 'Running'));
    else if (row.el.classList.contains('stopped')) parts.push('Stopped');
    else if (row.result?.backgroundTaskId) parts.push('');
    else if (hunks.length) {
      const { added, removed } = changeCount(hunks);
      if (added) parts.push(h('span', { class: 'added' }, `+${added}`));
      if (removed) parts.push(h('span', { class: 'removed' }, `−${removed}`));
    } else if (row.output !== undefined && summary.done !== undefined) parts.push(summary.done);
    else if (row.output !== undefined && !mcp && !agent) {
      const found = countOf(row.result);
      const lines = row.output ? row.output.replace(/\n$/, '').split('\n').length : 0;
      parts.push(found ?? (lines === 1 ? '1 line' : `${lines} lines`));
    }
    const problems = mcp && row.el.classList.contains('done') ? problemsOf(row.name, row.output ?? '') : null;
    if (problems) parts.push(...problemCount(problems));
    else if (mcp) parts.push('Request');
    const done = row.el.classList.contains('done');
    row.count.classList.toggle('opens', done && !!summary.opens);
    row.count.replaceChildren(...parts, ...(agent || (done && (summary.opens || row.name === 'Read')) ? [] : [icon('right', 12)]));
    if (row.el.classList.contains('open')) this.fill(row);
  }

  private fill(row: ToolRow): void {
    if (row.result?.answers) return row.detail.replaceChildren(answersView(row.input, row.result.answers));
    if (summarize(row.name, row.input).name === 'Agent') return row.detail.replaceChildren(agentView(String(row.input.prompt ?? ''), row.output));
    if (isMcp(row.name)) return row.detail.replaceChildren(block('IN', JSON.stringify(row.input, null, 2)));
    const hunks = hunksOf(row.name, row.input, row.result);
    const command = typeof row.input.command === 'string' ? row.input.command : '';
    const failed = row.el.classList.contains('failed');
    if (command && isCommand(row)) {
      const task = row.task;
      return row.detail.replaceChildren(...commandBox({ command, power: row.name === 'PowerShell', folder: this.folder().split(/[\\/]/).filter(Boolean).pop() ?? '', output: row.output, failed, moved: !!row.result?.backgroundedByUser, running: task?.status === 'running', open: task && (() => openTask(task.id)) }));
    }
    row.detail.replaceChildren(
      ...(hunks.length ? [diff(hunks, summarize(row.name, row.input).path, { later: this.loading, width: this.el.clientWidth || 400, split: this.wide })] : [block('IN', command || JSON.stringify(row.input, null, 2))]),
      ...(row.output !== undefined && (!hunks.length || failed) ? [block('OUT', row.output || '(no output)')] : []),
    );
  }

  private place(el: HTMLElement): void {
    if (!this.body) {
      this.body = h('div', { class: 'turn-body' });
      this.turn = h('section', { class: 'turn' }, this.body);
      this.el.append(this.turn);
    }
    if (this.lastText && !el.matches('.note, .step-notice')) this.lastText.el.classList.add('step');
    if (!el.matches('.aside, .step-notice')) this.lastText = null;
    if (!this.loading) el.classList.add('enter');
    this.body.append(el);
  }

  private markChanges(): void {
    const { body } = this;
    if (!body) return;
    body.querySelector('.turn-changes')?.remove();
    const rows = [...this.tools.values()].filter((row) => body.contains(row.el));
    const files = new Set(rows.filter(changedFile).map((row) => String(row.input.file_path).replaceAll('\\', '/').toLowerCase())).size;
    if (!files) return;
    const others = rows.some((row) => isCommand(row) || row.name === 'Agent' || row.name === 'Task');
    const line = h('button', { class: 'turn-changes', title: 'Review or undo these changes', click: () => {
      const turns = [...this.el.querySelectorAll<HTMLElement>('[data-prompt]')];
      const at = turns.findLastIndex((turn) => turn.contains(line) || turn.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING);
      if (at >= 0) this.review({ prompt: turns[at]!.dataset.prompt!, next: turns[at + 1]?.dataset.prompt, others }, line);
    } }, icon('file', 13), `${files} file${files === 1 ? '' : 's'} changed`, icon('right', 11));
    body.append(line);
  }

  private closeTurn(time?: number): void {
    this.markChanges();
    const row = this.lastText;
    this.lastText = null;
    if (!row?.text || !this.body) return;
    const at = Number(row.el.dataset.time) || time;
    const copy = h('button', { class: 'ghost', label: 'Copy response', title: 'Copy response', click: () => copyText(row.text, copy) }, icon('copy'));
    const save = h('button', { class: 'ghost', label: 'Bookmark response', title: 'Bookmark response', click: () => (save.classList.add('pressed'), mark(this.bookmark(row))) }, icon('bookmark'));
    const mark = (on: boolean): void => void save.classList.toggle('on', on);
    mark(isBookmarked(row.id));
    this.body.append(h('div', { class: 'footer' }, copy, save, h('span', { class: 'time' }, at ? timeText(at) : '')));
  }

  private bookmark(row: TextRow): boolean {
    const { id, title } = this.session();
    return toggleBookmark({ id: row.id, session: id, title, text: row.text.slice(0, 300), time: Date.now() });
  }
}

function noRewind(prompt: Prompt): void {
  prompt.id = '';
  prompt.el.querySelector<HTMLElement>('.bubble-rewind')!.hidden = true;
}

function countOf(result?: CliEvent): string | undefined {
  const said = (count: number, what: string): string => `${count.toLocaleString()} ${what}${count === 1 ? '' : 's'}`;
  if (typeof result?.numFiles !== 'number') return;
  if (result.mode === 'content') return typeof result.numLines === 'number' ? said(result.numLines, 'line') : undefined;
  if (result.mode === 'count') return typeof result.numMatches === 'number' ? said(result.numMatches, 'match').replace('matchs', 'matches') : undefined;
  return said(result.numFiles, 'file');
}

function isLong(bubble: HTMLElement): boolean {
  const text = bubble.querySelector('.bubble-text');
  return !!text && text.scrollHeight > text.clientHeight + 1;
}

function markLong(bubble: HTMLElement): void {
  bubble.classList.toggle('long', isLong(bubble));
}

function draw(row: TextRow, later = false): void {
  row.el.dataset.source = row.text;
  row.el.replaceChildren(renderMarkdown(row.text, later));
}

function fileLink(file: Attachment): HTMLElement {
  const label = token(file.name);
  if (!file.path) return h('span', { class: 'file-link' }, label);
  const link = h('a', { class: 'file-link' }, label);
  link.href = `${encodeURIComponent(file.path)}${file.from ? `#L${file.from}-${file.to}` : ''}`;
  return link;
}

export function picture(image: Embedded): HTMLImageElement {
  const el = h('img');
  el.src = `data:${image.mediaType};base64,${image.data}`;
  el.alt = 'Attached image';
  return el;
}

function cleanPrompt(raw: string): string {
  const command = /<command-name>(.*?)<\/command-name>/s.exec(raw)?.[1]?.trim();
  if (command) return `${command} ${/<command-args>(.*?)<\/command-args>/s.exec(raw)?.[1] ?? ''}`.trim();
  return raw
    .replace(/<(system-reminder|ide_selection|ide_opened_file|ide_diagnostics|local-command-stdout|local-command-stderr|local-command-caveat|task-notification)>.*?<\/\1>/gs, '')
    .trim();
}
