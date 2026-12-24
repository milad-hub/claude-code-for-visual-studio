import { isBookmarked, toggleBookmark } from './bookmarks.ts';
import { calm, h, timeText } from './dom.ts';
import type { CliEvent, Image } from './host.ts';
import { icon } from './icons.ts';
import { copyText, openTarget, renderMarkdown } from './markdown.ts';
import { activity, answersView, block, changeCount, diff, hunksOf, isPlanFile, resultText, summarize } from './tools.ts';

interface ToolRow { el: HTMLElement; head: HTMLButtonElement; count: HTMLElement; detail: HTMLElement; name: string; input: CliEvent; output?: string; result?: CliEvent; doing?: string }
export interface Prompt { id: string; text: string; images: Image[]; el: HTMLElement; first: boolean }
interface TextRow { el: HTMLElement; text: string; id: string }
interface Stream { kind: string; text: string; row?: TextRow; step?: HTMLElement; started: number; tool?: string }

const longestOpenDiff = 60;
const hiddenTools = new Set(['ToolSearch']);
const refusals = /^The user (?:said no|doesn't want to)/;
const interruptions = /^\[Request interrupted by user/;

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

  constructor(
    private readonly session: () => { id: string; title: string },
    private readonly rewind: (prompt: Prompt) => void,
  ) {}

  get rewindable(): Prompt[] {
    return this.prompts.filter((p) => p.id);
  }

  get edited(): boolean {
    return [...this.tools.values()].some((row) => row.el.classList.contains('done') && !isPlanFile(row.input.file_path) && hunksOf(row.name, row.input, row.result).length > 0);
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
  }

  addUser(text: string, images: Image[] = [], id = '', measure = true): void {
    this.closeTurn();
    const content = h('div', { class: 'bubble-text' }, text);
    const toggle = h('button', { class: 'ghost bubble-toggle', label: 'Show the whole message', click: () => bubble.classList.toggle('open') }, icon('down'));
    const bubble = h(
      'div',
      { class: 'bubble' },
      images.length > 0 && h('div', { class: 'bubble-images' }, ...images.map((image) => picture(image))),
      text.length > 0 && content,
      toggle,
    );
    const back = h('button', { class: 'ghost bubble-rewind', label: 'Rewind to before this message', title: 'Rewind to before this message', click: () => this.rewind(prompt) }, icon('rewind'));
    back.hidden = !id;
    this.body = h('div', { class: 'turn-body' });
    this.turn = h('section', { class: 'turn' }, h('div', { class: 'bubble-row' }, back, bubble), this.body);
    if (!this.loading) this.turn.classList.add('enter');
    const prompt: Prompt = { id, text, images, el: this.turn, first: this.empty };
    this.prompts.push(prompt);
    this.el.append(this.turn);
    if (measure) markLong(bubble);
  }

  cut(prompt: Prompt): void {
    const from = this.prompts.indexOf(prompt);
    if (from < 0) return;
    while (prompt.el.nextSibling) prompt.el.nextSibling.remove();
    prompt.el.remove();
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

  private compacted(): void {
    for (const prompt of this.prompts) {
      prompt.id = '';
      prompt.el.querySelector<HTMLElement>('.bubble-rewind')!.hidden = true;
    }
    this.note('Conversation compacted');
  }

  load(records: CliEvent[]): void {
    this.clear();
    this.loading = true;
    for (const record of records) {
      if (record.type === 'assistant') this.assistant(record);
      else this.historyUser(record);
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
    else if (event.type === 'user') this.results(event);
    else if (event.type === 'system' && event.subtype === 'compact_boundary') this.compacted();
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
    for (const tool of this.tools.values()) if (tool.output === undefined) tool.el.classList.remove('running');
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

  idle(): void {
    for (const id of this.tools.keys()) this.busyWith(id, '');
  }

  private interrupted(): void {
    this.place(h('div', { class: 'note step hollow' }, 'Interrupted'));
  }

  asText(): string {
    return [...this.el.querySelectorAll<HTMLElement>('.bubble-text, .answer')]
      .map((el) => (el.classList.contains('bubble-text') ? `## You\n\n${el.textContent}` : `## Answer\n\n${el.dataset.source ?? ''}`))
      .join('\n\n');
  }

  reveal(id: string): boolean {
    const target = [...this.el.querySelectorAll<HTMLElement>('.answer')].find((el) => el.dataset.id === id);
    target?.scrollIntoView({ block: 'center' });
    if (!calm()) target?.animate([{ background: 'var(--selected)' }, { background: 'transparent' }], 1400);
    return !!target;
  }

  private historyUser(record: CliEvent): void {
    const content = record.message?.content ?? record.attachment?.prompt;
    if (record.isCompactSummary) {
      this.compacted();
      return;
    }
    if (Array.isArray(content) && content.some((part) => part.type === 'tool_result')) {
      this.results(record);
      return;
    }
    const parts: CliEvent[] = typeof content === 'string' ? [{ type: 'text', text: content }] : (content ?? []);
    const raw = parts.filter((p) => p.type === 'text').map((p) => p.text as string).join('\n');
    if (interruptions.test(raw)) {
      this.interrupted();
      return;
    }
    const text = cleanPrompt(raw);
    const images = parts.filter((p) => p.type === 'image' && p.source?.type === 'base64').map((p) => ({ mediaType: p.source.media_type, data: p.source.data }));
    if (text || images.length) this.addUser(text, images, record.uuid ?? '', false);
  }

  private results(event: CliEvent): void {
    const content = event.message?.content;
    if (!Array.isArray(content)) return;
    for (const part of content) {
      if (part.type === 'text' && interruptions.test(part.text)) this.interrupted();
      if (part.type !== 'tool_result') continue;
      const row = this.tools.get(part.tool_use_id);
      if (!row) continue;
      row.output = resultText(part.content);
      row.result = event.tool_use_result ?? event.toolUseResult;
      row.doing = '';
      row.el.classList.remove('running');
      const stopped = part.is_error && refusals.test(row.output);
      row.el.classList.add(stopped ? 'stopped' : part.is_error ? 'failed' : 'done');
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
        const row = this.completeThinking(part.thinking);
        if (row) row.dataset.id = id;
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

  private completeThinking(text: string): HTMLElement | undefined {
    const open = [...this.streams.entries()].find(([, s]) => s.kind === 'thinking');
    if (!open) {
      return text ? this.thinkingRow('Thought', text) : undefined;
    }
    this.streams.delete(open[0]);
    const seconds = Math.max(1, Math.round((Date.now() - open[1].started) / 1000));
    const row = this.thinkingRow(`Thought for ${seconds}s`, text || open[1].text, false);
    open[1].step?.replaceWith(row);
    return row;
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
      }
      this.streams.set(event.index, started);
    } else if (event.type === 'content_block_delta') {
      const open = this.streams.get(event.index);
      if (!open) return;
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
      const el = h('div', { class: 'step tool running' });
      const count = h('span', { class: 'count' });
      const head = h('button', { class: 'step-head' });
      const detail = h('div', { class: 'detail' });
      row = { el, head, count, detail, name, input };
      const created = row;
      head.addEventListener('click', () => {
        if (el.classList.toggle('open')) this.fill(created);
      });
      el.append(head, detail);
      this.tools.set(id, row);
      this.place(el);
    }
    row.input = input;
    this.describe(row);
  }

  private describe(row: ToolRow): void {
    const summary = summarize(row.name, row.input);
    const label = summary.path
      ? h('a', { class: 'file', title: summary.path, click: (event) => (event.stopPropagation(), event.preventDefault(), openTarget(summary.path!)) }, summary.text)
      : h('strong', {}, summary.text);
    row.head.replaceChildren(h('span', { class: 'step-title' }, summary.name && h('span', { class: 'tool-name' }, summary.name), ' ', label), row.count);
    const hunks = hunksOf(row.name, row.input, row.result);
    const parts: (string | Node)[] = [];
    if (row.doing) parts.push(h('span', { class: 'doing' }, row.doing));
    else if (row.el.classList.contains('failed')) parts.push(h('span', { class: 'removed' }, 'Failed'));
    else if (row.el.classList.contains('stopped')) parts.push('Stopped');
    else if (hunks.length) {
      const { added, removed } = changeCount(hunks);
      if (added) parts.push(h('span', { class: 'added' }, `+${added}`));
      if (removed) parts.push(h('span', { class: 'removed' }, `−${removed}`));
    } else if (row.output !== undefined && summary.done) parts.push(summary.done);
    else if (row.output !== undefined) {
      const lines = row.output ? row.output.replace(/\n$/, '').split('\n').length : 0;
      parts.push(lines === 1 ? '1 line' : `${lines} lines`);
    }
    row.count.replaceChildren(...parts, icon('right', 12));
    if (row.el.classList.contains('open')) this.fill(row);
  }

  private fill(row: ToolRow): void {
    if (row.result?.answers) return row.detail.replaceChildren(answersView(row.input, row.result.answers));
    const hunks = hunksOf(row.name, row.input, row.result);
    const command = typeof row.input.command === 'string' ? row.input.command : '';
    const failed = row.el.classList.contains('failed');
    row.detail.replaceChildren(
      ...(hunks.length ? [diff(hunks, summarize(row.name, row.input).path, this.loading)] : [block('IN', command || JSON.stringify(row.input, null, 2))]),
      ...(row.output !== undefined && (!hunks.length || failed) ? [block('OUT', row.output || '(no output)')] : []),
    );
  }

  private place(el: HTMLElement): void {
    if (!this.body) {
      this.body = h('div', { class: 'turn-body' });
      this.turn = h('section', { class: 'turn' }, this.body);
      this.el.append(this.turn);
    }
    if (this.lastText && !el.classList.contains('note')) this.lastText.el.classList.add('step');
    if (!el.classList.contains('aside')) this.lastText = null;
    if (!this.loading) el.classList.add('enter');
    this.body.append(el);
  }

  private closeTurn(time?: number): void {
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

export function picture(image: Image): HTMLImageElement {
  const el = h('img');
  el.src = `data:${image.mediaType};base64,${image.data}`;
  el.alt = 'Attached image';
  return el;
}

export function cleanPrompt(raw: string): string {
  const command = /<command-name>(.*?)<\/command-name>/s.exec(raw)?.[1]?.trim();
  if (command) return `${command} ${/<command-args>(.*?)<\/command-args>/s.exec(raw)?.[1] ?? ''}`.trim();
  return raw
    .replace(/<(system-reminder|ide_selection|ide_opened_file|ide_diagnostics|local-command-stdout|local-command-stderr|local-command-caveat|task-notification)>.*?<\/\1>/gs, '')
    .trim();
}
