import type { CliEvent } from '../host.ts';
import { type Task } from '../panels/tasks.ts';
import { calm, h, momentText, spanText } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { say } from '../ui/say.ts';
import { type Attachment, type Embedded, fromCli, pastedTexts, typedText } from './attachments.ts';
import { toggleBookmark } from './bookmarks.ts';
import { dayText, divider, draw, drawGrowing, failureLine, footer, summaryToggle, taskNotice, type TextRow, thinkingStep, thoughtNote } from './lines.ts';
import { matches, most } from './matches.ts';
import { findPaths } from './paths.ts';
import { markLong, noRewind, type Prompt, promptHeading, rewindButton, type Turn, userBubble } from './prompt.ts';
import { cleanPrompt, compactLabel, isBoundary, isInterruption, isSummary, olderEnd, recordWords, shownFrom, taskNote } from './records.ts';
import { changedIn, Step, type StepPlace } from './step.ts';
import { activity, resultText } from './tools.ts';

const wideWidth = 800;
const longestUpdate = 400;
const hiddenTools = new Set(['ToolSearch']);

interface Stream { kind: string; text: string; row?: TextRow; step?: HTMLElement; started: number; tool?: string }

function isUpdate(thought: string, display?: string): boolean {
  if (display) return !!thought && display === 'updates';
  return !!thought && thought.length <= longestUpdate;
}

const hasResult = (content: unknown): boolean => Array.isArray(content) && content.some((part) => part.type === 'tool_result');

function promptOf(content: unknown): { raw: string; embedded: Embedded[]; pasted: string[] } {
  const parts: CliEvent[] = typeof content === 'string' ? [{ type: 'text', text: content }] : ((content as CliEvent[]) ?? []);
  const files = parts.filter((part) => (part.type === 'image' || part.type === 'document') && part.source?.type === 'base64');
  const blocks = parts.filter((part) => part.type === 'text').map((part) => part.text as string);
  return {
    raw: typedText(blocks),
    pasted: pastedTexts(blocks),
    embedded: files.map(({ source }) => ({ mediaType: source.media_type, data: source.data })),
  };
}

export class Transcript {
  readonly el = h('div', { class: 'transcript' });
  private turn: HTMLElement | null = null;
  private body: HTMLElement | null = null;
  private prompts: Prompt[] = [];
  private steps = new Map<string, Step>();
  private streams = new Map<number, Stream>();
  private lastText: TextRow | null = null;
  lastFailure = '';
  private streamMessage = '';
  private redraw = 0;
  private dirty = new Set<Stream>();
  private loading = false;
  private wide = false;
  private older: CliEvent[] = [];
  private counted: { query: string; records: CliEvent[]; counts: number[] } = { query: '', records: [], counts: [] };
  private day = 0;
  private top: { day: number; line?: HTMLElement } = { day: 0 };
  private compact: { line: HTMLElement; manual: boolean } | null = null;
  private readonly place: StepPlace;

  constructor(
    private readonly session: () => { id: string; title: string },
    private readonly rewind: (prompt: Prompt) => void,
    folder: () => string,
    toBackground: (tool: string) => void,
    private readonly review: (turn: Turn) => void,
  ) {
    this.place = { folder, toBackground, width: () => this.el.clientWidth, wide: () => this.wide, loading: () => this.loading };
    new ResizeObserver(() => {
      const wide = this.el.clientWidth >= wideWidth;
      if (!this.el.clientWidth || wide === this.wide) return;
      this.wide = wide;
      for (const step of this.steps.values()) step.resized();
    }).observe(this.el);
  }

  get rewindable(): Prompt[] {
    return this.prompts.filter((p) => p.id);
  }

  get said(): Prompt[] {
    return this.prompts.toReversed();
  }

  get lastReply(): HTMLElement | undefined {
    return [...(this.turn?.querySelectorAll<HTMLElement>('.answer') ?? [])].at(-1);
  }

  get edited(): boolean {
    return [...this.steps.values()].some((step) => step.changedFile);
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
    this.steps.clear();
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
    const bubble = userBubble(text, files);
    if (time) bubble.dataset.tip = momentText(time);
    this.body = h('div', { class: 'turn-body' });
    const row = h('div', { class: 'bubble-row' }, rewindButton(id, () => this.rewind(prompt)), bubble);
    this.turn = h('section', { class: 'turn' }, promptHeading(text), row, this.body);
    if (id) this.turn.dataset.prompt = id;
    if (!this.loading) this.turn.classList.add('enter');
    const prompt: Prompt = { id, text, files, el: this.turn, first: !this.prompts.length && !this.older.length, line, dayBefore };
    this.prompts.push(prompt);
    this.el.append(this.turn);
    if (measure) markLong([bubble]);
  }

  cut(prompt: Prompt): void {
    const from = this.prompts.indexOf(prompt);
    if (from < 0) return;
    while (prompt.el.nextSibling) prompt.el.nextSibling.remove();
    prompt.el.remove();
    prompt.line?.remove();
    for (const [id, step] of this.steps) if (!this.el.contains(step.el)) this.steps.delete(id);
    this.day = prompt.dayBefore;
    this.prompts.length = from;
    this.turn = this.body = this.lastText = null;
  }

  retract(ids: unknown, restarted = false): void {
    if (restarted) {
      for (const open of this.streams.values()) this.drop(open.row?.el ?? open.step ?? this.steps.get(open.tool ?? '')?.el);
      this.streams.clear();
      this.dirty.clear();
    }
    if (!Array.isArray(ids)) return;
    for (const el of this.el.querySelectorAll<HTMLElement>('[data-id]')) if (ids.includes(el.dataset.id)) this.drop(el);
  }

  private drop(el: HTMLElement | undefined): void {
    if (this.lastText?.el === el) this.lastText = null;
    for (const [id, step] of this.steps) if (step.el === el) this.steps.delete(id);
    el?.remove();
  }

  private compacted(event: CliEvent = {}): void {
    this.prompts.forEach(noRewind);
    if (event.timestamp) this.startDay(Date.parse(event.timestamp));
    const { label, manual } = compactLabel(event);
    this.compact = { line: this.split(divider(h('span', {}, label))), manual };
  }

  private compactSummary(text: string): void {
    if (!this.compact) this.compacted();
    const { line } = this.compact!;
    const label = line.querySelector('span');
    if (!label || !text.trim()) return;
    const { button, box } = summaryToggle(label.textContent, text);
    label.replaceWith(button);
    line.after(box);
  }

  load(records: CliEvent[]): void {
    this.clear();
    const from = shownFrom(records);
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
    const { prompts, steps, turn, body, lastText, streams, day, top, compact } = this;
    const nodes = [...this.el.childNodes];
    const from = olderEnd(this.older);
    const records = this.older.slice(from);
    this.older = this.older.slice(0, from);
    this.el.replaceChildren();
    this.prompts = [];
    this.steps = new Map();
    this.streams = new Map();
    this.turn = this.body = this.lastText = this.compact = null;
    this.day = 0;
    this.top = { day: 0 };
    this.read(records);
    if (compact) this.prompts.forEach(noRewind);
    const sameDay = this.day === top.day;
    if (this.day && sameDay) top.line?.remove();
    else if (this.day && top.day && !top.line) this.el.append(divider(h('span', {}, dayText(top.day))));
    this.el.append(...nodes.filter((node) => node !== top.line || !sameDay));
    if (!this.top.day) this.top = top;
    this.prompts.push(...prompts);
    for (const [id, step] of steps) this.steps.set(id, step);
    Object.assign(this, { turn, body, lastText, streams, compact, day });
    this.offerOlder();
    this.el.dispatchEvent(new CustomEvent('older', { bubbles: true, detail: this.el.offsetHeight - height }));
  }

  drawFolded(query: string): void {
    let count = 0;
    for (const step of this.steps.values()) if (count < most) count += step.drawFor(query);
  }

  private olderCounts(query: string): number[] {
    if (this.counted.query !== query || this.counted.records !== this.older)
      this.counted = { query, records: this.older, counts: this.older.map((record) => matches(recordWords(record), query).length) };
    return this.counted.counts;
  }

  olderMatches(query: string): number {
    return this.olderCounts(query).reduce((sum, count) => sum + count, 0);
  }

  showOlderMatch(query: string): void {
    const at = this.olderCounts(query).findLastIndex(Boolean);
    while (at >= 0 && this.older.length > at) this.showOlder();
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
    markLong([...this.el.querySelectorAll<HTMLElement>('.bubble')]);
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
      if (isSummary(event, text)) this.compactSummary(text);
      else this.results(event);
    } else if (isBoundary(event)) this.compacted(event);
  }

  busyWith(tool: string, doing: string): void {
    this.steps.get(tool)?.busyWith(doing);
  }

  inputOf(tool: string): CliEvent | undefined {
    return this.steps.get(tool)?.input;
  }

  learn(tool: string, input: CliEvent): void {
    this.steps.get(tool)?.learn(input);
  }

  finish(result?: CliEvent): void {
    this.flush();
    for (const open of this.streams.values()) open.step?.replaceWith(this.thinkingRow('Thought', open.text, false));
    this.streams.clear();
    for (const step of this.steps.values()) step.stop();
    this.closeTurn(Date.now(), result);
  }

  note(text: string, error = false, action?: [string, () => void]): void {
    say(text);
    this.put(h('div', { class: error ? 'note error' : 'note' }, text, action && h('button', { class: 'note-action', click: action[1] }, action[0])));
  }

  failure(text: string): void {
    this.lastFailure = text;
    this.put(failureLine(text));
  }

  aside(text: string): void {
    say(text);
    this.put(h('div', { class: 'note aside' }, text));
  }

  taskChanged(task: Task): void {
    this.steps.get(task.tool)?.follow(task);
  }

  agentReport(tool: string, text: string): void {
    this.steps.get(tool)?.report(text);
  }

  offerBackground(): void {
    for (const step of this.steps.values()) step.offerBackground();
  }

  liveOutput(tool: string, text: string): void {
    if (this.steps.get(tool)?.showLive(text)) this.el.dispatchEvent(new Event('grow', { bubbles: true }));
  }

  taskEnded(title: string, status: string, agent = false, about = ''): void {
    this.put(taskNotice(title, status, agent, about));
  }

  private historyTask(raw: string): boolean {
    const note = taskNote(raw);
    if (!note) return false;
    const { summary, status } = note;
    const step = this.steps.get(note.tool);
    const title = String(step?.input.description || /"(.+)"/s.exec(summary)?.[1] || summary);
    step?.backgroundEnded(status);
    step?.report(note.report);
    if (title) this.taskEnded(title, status, step?.isAgent, summary);
    return true;
  }

  idle(): void {
    for (const step of this.steps.values()) step.idle();
  }

  private interrupted(): void {
    this.put(h('div', { class: 'note step hollow' }, 'Interrupted'));
  }

  asText(): string {
    while (this.older.length) this.showOlder();
    return [...this.el.querySelectorAll<HTMLElement>('.bubble-text, .answer')]
      .map((el) => (el.classList.contains('bubble-text') ? `## You\n\n${el.textContent}` : `## Answer\n\n${el.dataset.source ?? ''}`))
      .join('\n\n');
  }

  reveal(id: string): boolean {
    const rows = (): NodeListOf<HTMLElement> => this.el.querySelectorAll('.answer, [data-prompt]');
    const find = (): HTMLElement | undefined => [...rows()].find((el) => id === (el.dataset.id ?? el.dataset.prompt));
    let target = find();
    while (!target && this.older.length) {
      this.showOlder();
      target = find();
    }
    target?.scrollIntoView({ block: 'center' });
    if (!calm()) target?.animate([{ background: 'var(--selected)' }, { background: 'transparent' }], 1400);
    return !!target;
  }

  addElsewhere(event: CliEvent): boolean {
    const { raw, embedded } = promptOf(event.message?.content);
    if (isInterruption(raw) || (!cleanPrompt(raw) && !embedded.length)) return false;
    this.historyUser({ ...event, timestamp: event.timestamp ?? new Date().toISOString() });
    markLong([...this.turn!.querySelectorAll<HTMLElement>('.bubble')]);
    return true;
  }

  private historyUser(record: CliEvent): void {
    const content = record.message?.content ?? record.attachment?.prompt;
    if (record.isCompactSummary) return this.compactSummary(resultText(content));
    if (hasResult(content)) return this.results(record);
    const { raw, embedded, pasted } = promptOf(content);
    if (isInterruption(raw)) {
      this.interrupted();
      return;
    }
    if (this.historyTask(raw)) return;
    const { text, files } = fromCli(cleanPrompt(raw), embedded, pasted);
    if (!text && !files.length) return;
    this.addUser(text, files, record.uuid ?? '', false, Date.parse(record.timestamp) || 0);
    if (this.compact?.manual && /^\/compact\b/.test(text)) this.putBeforeLine(this.compact.line);
  }

  private putBeforeLine(line: HTMLElement): void {
    const next = line.nextElementSibling;
    const last = next?.matches('.compact-summary') ? next : line;
    if (last.nextElementSibling !== this.turn) return;
    noRewind(this.prompts.at(-1)!);
    line.before(this.turn!);
    this.turn = this.body = null;
  }

  private results(event: CliEvent): void {
    const content = event.message?.content;
    if (!Array.isArray(content)) return;
    for (const part of content) {
      if (part.type === 'text' && isInterruption(part.text)) this.interrupted();
      if (part.type !== 'tool_result') continue;
      this.steps.get(part.tool_use_id)?.complete(part, event.tool_use_result ?? event.toolUseResult);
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
      else for (const el of this.addPart(part, event)) el.dataset.id = id;
    }
  }

  private addPart(part: CliEvent, event: CliEvent): HTMLElement[] {
    if (part.type === 'thinking') return this.completeThinking(part.thinking, event.thinkingDurationMs, event.thinkingDisplay);
    if (part.type !== 'tool_use') return [];
    this.tool(part.id, part.name, part.input ?? {});
    const step = this.steps.get(part.id);
    return step ? [step.el] : [];
  }

  private take(kind: string): Stream | undefined {
    for (const [index, open] of this.streams) {
      if (open.kind !== kind) continue;
      this.streams.delete(index);
      this.dirty.delete(open);
      return open;
    }
    return undefined;
  }

  private completeText(text: string, id: string, time?: number): void {
    const open = this.take('text');
    if (!text.trim()) return;
    const row = open?.row ?? this.textRow();
    row.text = text;
    row.id = id;
    row.el.dataset.id = id;
    if (time) row.el.dataset.time = String(time);
    draw(row, this.loading);
    findPaths(row.el, this.loading);
  }

  private completeThinking(text: string, ms?: number, display?: string): HTMLElement[] {
    const open = this.take('thinking');
    const thought = text || open?.text || '';
    if (!open && !thought && !ms) return [];
    const span = ms || (open && Date.now() - open.started);
    const title = span ? `Thought for ${spanText(Math.max(1000, Math.round(span / 1000) * 1000))}` : 'Thought';
    const update = isUpdate(thought, display);
    const row = this.thinkingRow(title, update ? '' : thought, !open);
    open?.step?.replaceWith(row);
    if (!update) return [row];
    const note = thoughtNote(thought);
    row.after(note);
    return [row, note];
  }

  private stream(event: CliEvent): void {
    if (event.type === 'message_start') {
      this.streamMessage = event.message?.id ?? '';
      this.streams.clear();
    } else if (event.type === 'content_block_start') this.startBlock(event);
    else if (event.type === 'content_block_delta') {
      const open = this.streams.get(event.index);
      if (open) this.grow(open, event.delta);
    }
  }

  private startBlock({ index, content_block: made }: CliEvent): void {
    const started: Stream = { kind: made.type, text: '', started: Date.now() };
    if (started.kind === 'text') started.row = this.textRow();
    if (started.kind === 'thinking') started.step = this.thinkingRow('Thinking…', '');
    if (started.kind === 'tool_use') {
      started.tool = made.id;
      this.tool(made.id, made.name, {});
      this.steps.get(made.id)?.startWriting();
    }
    this.streams.set(index, started);
  }

  private grow(open: Stream, delta: CliEvent): void {
    if (delta.type === 'input_json_delta') {
      const lines = `${open.text}${delta.partial_json}`.match(/(?<!\\)(?:\\\\)*\\n/g)?.length ?? 0;
      open.text = /\\+$/.exec(delta.partial_json)?.[0] ?? '';
      this.steps.get(open.tool ?? '')?.wrote(lines);
      return;
    }
    open.text += delta.text ?? delta.thinking ?? '';
    if (!open.row) return;
    this.dirty.add(open);
    this.redraw ||= requestAnimationFrame(() => setTimeout(() => this.flush(), 60));
  }

  private flush(): void {
    this.redraw = 0;
    for (const open of this.dirty) {
      open.row!.text = open.text;
      drawGrowing(open.row!);
    }
    this.dirty.clear();
    this.el.dispatchEvent(new Event('grow', { bubbles: true }));
  }

  private textRow(): TextRow {
    const row: TextRow = { el: h('div', { class: 'answer md' }), text: '', id: this.streamMessage };
    this.put(row.el);
    this.lastText = row;
    return row;
  }

  private thinkingRow(label: string, text: string, place = true): HTMLElement {
    const row = thinkingStep(label, text);
    if (place) this.put(row);
    return row;
  }

  private tool(id: string, name: string, input: CliEvent): void {
    if (hiddenTools.has(name)) return;
    let step = this.steps.get(id);
    if (!step) {
      step = new Step(id, name, this.place);
      this.steps.set(id, step);
      this.put(step.el);
    }
    step.use(input);
  }

  private put(el: HTMLElement): void {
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
    const steps = [...this.steps.values()].filter((step) => body.contains(step.el));
    const files = changedIn(steps);
    const agents = steps.some((step) => step.agentEdits);
    if (!files && !agents) return;
    const more = agents ? ' or more' : '';
    const said = files ? `${files}${more} file${files === 1 && !agents ? '' : 's'} changed` : 'Files changed by a subagent';
    const others = steps.some((step) => step.isCommand || step.isAgent);
    const line = h('button', { class: 'turn-changes', title: 'Review or undo these changes', click: () => {
      const turns = [...this.el.querySelectorAll<HTMLElement>('[data-prompt]')];
      const at = turns.findLastIndex((turn) => turn.contains(line) || turn.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING);
      if (at >= 0) this.review({ prompt: turns[at]!.dataset.prompt!, next: turns[at + 1]?.dataset.prompt, others });
    } }, icon('file', 13), said, icon('right', 11));
    body.append(line);
  }

  private closeTurn(time?: number, result?: CliEvent): void {
    this.markChanges();
    const row = this.lastText;
    this.lastText = null;
    if (!row?.text || !this.body) return;
    this.body.append(footer(row, time, () => this.bookmark(row), result));
  }

  private bookmark(row: TextRow): boolean {
    const { id, title } = this.session();
    return toggleBookmark({ id: row.id, session: id, title, text: row.text.slice(0, 300), time: Date.now() });
  }
}
