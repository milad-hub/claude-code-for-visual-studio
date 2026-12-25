import type { CliEvent } from '../host.ts';
import { openTask, type Task } from '../panels/tasks.ts';
import { type Child, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { openTarget } from '../ui/markdown.ts';
import { backgroundId, commandBox, exitCode } from './command.ts';
import { changeCount, diff, folderOf, hunksOf, relativePath } from './diff.ts';
import { type Problems, problemsOf } from './problems.ts';
import { agentView, answersView, block, isMcp, isPlanFile, resultText, resultView, summarize, type Summary } from './tools.ts';

const longestOpenDiff = 60;
const written: Record<string, string> = { Bash: 'command', PowerShell: 'command', Write: 'file', Edit: 'edit', MultiEdit: 'edits', NotebookEdit: 'edit', Agent: 'prompt', Task: 'prompt' };
const refusals = /^The user (?:said no|doesn't want to)/;

export interface StepPlace { folder: () => string; width: () => number; wide: () => boolean; loading: () => boolean; toBackground: (tool: string) => void }

export class Step {
  readonly el: HTMLElement;
  input: CliEvent = {};
  private readonly head = h('button', { class: 'step-head' });
  private readonly count = h('span', { class: 'count' });
  private readonly detail = h('div', { class: 'detail' });
  private readonly live = h('div', { class: 'step-live' });
  private readonly action: HTMLButtonElement;
  private readonly name: string;
  private readonly at: StepPlace;
  private output?: string;
  private result?: CliEvent;
  private doing = '';
  private writing?: number;
  private task?: Task;

  constructor(id: string, name: string, at: StepPlace) {
    this.name = name;
    this.at = at;
    this.el = h('div', { class: name === 'AskUserQuestion' ? 'step tool running asks' : 'step tool running' });
    this.action = h('button', { class: 'step-action', click: () => ((this.action.disabled = true), at.toBackground(id)) }, 'Run in background');
    this.action.hidden = true;
    this.head.addEventListener('click', () => {
      if (this.output !== undefined && name === 'Read' && this.is('done')) return;
      if (this.el.classList.toggle('open')) this.fill();
    });
    this.el.append(this.head, this.action, this.detail, this.live);
  }

  get isCommand(): boolean {
    return this.name === 'Bash' || this.name === 'PowerShell';
  }

  get isAgent(): boolean {
    return this.name === 'Agent' || this.name === 'Task';
  }

  get changedFile(): boolean {
    return this.is('done') && !isPlanFile(this.input.file_path) && this.hunks.length > 0;
  }

  get inBackground(): boolean {
    return !!this.result?.backgroundTaskId;
  }

  private get hunks(): ReturnType<typeof hunksOf> {
    return hunksOf(this.name, this.input, this.result);
  }

  private is(look: string): boolean {
    return this.el.classList.contains(look);
  }

  use(input: CliEvent): void {
    this.input = input;
    this.writing = undefined;
    this.describe();
  }

  learn(input: CliEvent): void {
    this.input = { ...this.input, ...input };
    this.describe();
  }

  startWriting(): void {
    if (!written[this.name]) return;
    this.writing = 1;
    this.describe();
  }

  wrote(lines: number): void {
    if (!this.writing || !lines) return;
    this.writing += lines;
    this.describe();
  }

  busyWith(doing: string): void {
    if (this.doing === doing) return;
    this.doing = doing;
    this.describe();
  }

  follow(task: Task): void {
    this.task = task;
    if (task.background || task.status !== 'running') this.live.replaceChildren();
    this.markBackground();
    this.describe();
  }

  offerBackground(): void {
    this.action.disabled = false;
  }

  showLive(text: string): boolean {
    if (this.output !== undefined || !text.trim()) return false;
    this.live.replaceChildren(...text.trimEnd().split('\n').slice(-5).map((line) => h('div', { class: 'output-line' }, line || ' ')));
    return true;
  }

  idle(): void {
    this.task = undefined;
    if (this.output === undefined) this.live.replaceChildren();
    this.markBackground();
    this.busyWith('');
    if (this.action.hidden === false || this.inBackground) this.describe();
  }

  stop(): void {
    if (this.output !== undefined || !this.is('running')) return;
    this.el.classList.remove('running');
    this.writing = undefined;
    this.live.replaceChildren();
    this.describe();
  }

  backgroundEnded(status: string): void {
    if (this.inBackground) this.el.classList.add(status === 'completed' ? 'done' : status === 'failed' ? 'failed' : 'stopped');
  }

  resized(): void {
    if (this.is('open') && this.detail.querySelector('.diff')) this.fill();
  }

  complete(part: CliEvent, result?: CliEvent): void {
    const output = resultText(part.content).replace(/^<tool_use_error>([\s\S]*)<\/tool_use_error>$/, '$1');
    this.output = output;
    this.writing = undefined;
    this.live.replaceChildren();
    this.result = result;
    if (isMcp(this.name)) this.live.replaceChildren(resultView(output, !!problemsOf(this.name, output)));
    this.doing = '';
    this.el.classList.remove('running');
    this.el.classList.add(part.is_error && refusals.test(output) ? 'stopped' : part.is_error ? 'failed' : 'done');
    if (this.isCommand && (this.is('failed') || this.inBackground || (!part.is_error && backgroundId(output)))) this.el.classList.add('open');
    if (this.inBackground) this.markBackground();
    if (!this.at.loading()) this.el.classList.add('landed');
    const changed = part.is_error ? 0 : this.hunks.reduce((sum, hunk) => sum + hunk.lines.length, 0);
    if ((changed && changed <= longestOpenDiff && !isPlanFile(this.input.file_path)) || result?.answers) this.el.classList.add('open');
    this.describe();
  }

  private markBackground(): void {
    if (this.output === undefined || !this.inBackground) return;
    const status = this.task?.status;
    this.el.classList.toggle('background', status === 'running');
    this.el.classList.toggle('done', status === 'completed');
    this.el.classList.toggle('failed', status === 'failed');
    this.el.classList.toggle('stopped', status === 'stopped');
  }

  private describe(): void {
    const summary = summarize(this.name, this.input);
    const waiting = this.writing !== undefined;
    this.el.classList.toggle('writing', waiting);
    this.action.hidden = !(this.task?.type === 'local_bash' && this.task.status === 'running' && !this.task.background && this.output === undefined);
    const agent = summary.name === 'Agent';
    const mcp = isMcp(this.name);
    this.head.replaceChildren(h('span', { class: 'step-title' }, summary.name && h('span', { class: 'tool-name' }, summary.name, mcp && ' ·'), ' ', this.label(summary, waiting), ...(waiting ? [] : this.about(summary)), agent && !waiting && icon('right', 12)), this.count);
    if (waiting) {
      this.count.replaceChildren(this.writing! > 1 ? `${this.writing} lines so far` : '');
      return;
    }
    const done = this.is('done');
    this.count.classList.toggle('opens', done && !!summary.opens);
    this.count.replaceChildren(...this.outcome(summary, agent, mcp), ...(agent || (done && (summary.opens || this.name === 'Read')) ? [] : [icon('right', 12)]));
    if (this.is('open')) this.fill();
  }

  private label(summary: Summary, waiting: boolean): HTMLElement {
    const target = summary.link ?? summary.path;
    if (waiting) return h('strong', {}, `Writing the ${written[this.name]}…`);
    if (target) return h('a', { class: 'file', title: target, click: (event) => (event.stopPropagation(), event.preventDefault(), openTarget(target)) }, summary.text);
    return h(summary.code ? 'code' : 'strong', {}, summary.text);
  }

  private about(summary: Summary): Child[] {
    const root = this.at.folder();
    const within = summary.within && relativePath(summary.within, root);
    const folder = summary.path && folderOf(summary.path, root);
    return [summary.about && h('span', { class: 'about' }, summary.about), within && h('span', { class: 'about' }, `(in ${within})`), folder && h('span', { class: 'folder' }, folder)];
  }

  private outcome(summary: Summary, agent: boolean, mcp: boolean): (string | Node)[] {
    const parts: (string | Node)[] = [];
    const { hunks } = this;
    if (this.doing) parts.push(h('span', { class: 'doing' }, this.doing));
    else if (this.is('failed')) {
      const code = this.output === undefined ? undefined : exitCode(this.output);
      parts.push(h('span', { class: 'badge bad' }, code ? `Exit code ${code}` : 'Failed'));
    } else if (this.is('background')) parts.push(h('span', { class: 'badge' }, 'Running'));
    else if (this.is('stopped')) parts.push('Stopped');
    else if (this.inBackground) parts.push('');
    else if (hunks.length) {
      const { added, removed } = changeCount(hunks);
      if (added) parts.push(h('span', { class: 'added' }, `+${added}`));
      if (removed) parts.push(h('span', { class: 'removed' }, `−${removed}`));
    } else if (this.output !== undefined && summary.done !== undefined) parts.push(summary.done);
    else if (this.output !== undefined && !mcp && !agent) {
      const lines = this.output ? this.output.replace(/\n$/, '').split('\n').length : 0;
      parts.push(countOf(this.result) ?? (lines === 1 ? '1 line' : `${lines} lines`));
    }
    const problems = mcp && this.is('done') ? problemsOf(this.name, this.output ?? '') : null;
    if (problems) parts.push(...problemCount(problems));
    else if (mcp) parts.push('Request');
    return parts;
  }

  private fill(): void {
    this.detail.replaceChildren(...this.content());
  }

  private content(): Node[] {
    const { hunks, input, output, task } = this;
    if (this.result?.answers) return [answersView(input, this.result.answers)];
    if (summarize(this.name, input).name === 'Agent') return [agentView(String(input.prompt ?? ''), output)];
    if (isMcp(this.name)) return [block('IN', JSON.stringify(input, null, 2))];
    const command = typeof input.command === 'string' ? input.command : '';
    const failed = this.is('failed');
    if (command && this.isCommand)
      return commandBox({ command, power: this.name === 'PowerShell', folder: this.at.folder().split(/[\\/]/).filter(Boolean).pop() ?? '', output, failed, moved: !!this.result?.backgroundedByUser, running: task?.status === 'running', open: task && (() => openTask(task.id)) });
    return [
      ...(hunks.length ? [diff(hunks, summarize(this.name, input).path, { later: this.at.loading(), width: this.at.width() || 400, split: this.at.wide() })] : [block('IN', command || JSON.stringify(input, null, 2))]),
      ...(output !== undefined && (!hunks.length || failed) ? [block('OUT', output || '(no output)')] : []),
    ];
  }
}

const problemCount = ({ errors, warnings, ended }: Problems): HTMLElement[] => {
  const some = (count: number, kind: 'error' | 'warning'): HTMLElement | null => (count ? h('span', { class: `problem ${kind}` }, `${count} ${kind}${count === 1 ? '' : 's'}`) : null);
  const found = [ended && !(ended === 'Build failed' && errors) ? h('span', {}, ended) : null, some(errors, 'error'), some(warnings, 'warning')].filter((part) => part !== null);
  return found.length ? found : [h('span', {}, 'No errors')];
};

function countOf(result?: CliEvent): string | undefined {
  const said = (count: number, what: string): string => `${count.toLocaleString()} ${what}${count === 1 ? '' : 's'}`;
  if (typeof result?.numFiles !== 'number') return;
  if (result.mode === 'content') return typeof result.numLines === 'number' ? said(result.numLines, 'line') : undefined;
  if (result.mode === 'count') return typeof result.numMatches === 'number' ? said(result.numMatches, 'match').replace('matchs', 'matches') : undefined;
  return said(result.numFiles, 'file');
}
