import type { CliEvent } from '../host.ts';
import { openTask, type Task } from '../panels/tasks.ts';
import { type Child, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { openTarget } from '../ui/markdown.ts';
import { thumbnail } from '../ui/picture.ts';
import { backgroundId, commandBox, exitCode } from './command.ts';
import { changeCount, diff, folderOf, hunksOf, relativePath } from './diff.ts';
import { peek, setOpen } from './folded.ts';
import { matches } from './matches.ts';
import { type Problems, problemsOf } from './problems.ts';
import { wordsIn } from './records.ts';
import {
  agentView,
  answersView,
  block,
  isMcp,
  isOpinion,
  isPlanFile,
  opinionView,
  picturesIn,
  refusalText,
  resultText,
  resultView,
  summarize,
  type Summary,
} from './tools.ts';

const longestOpenDiff = 60;
const written: Record<string, string> = {
  Bash: 'command',
  PowerShell: 'command',
  Write: 'file',
  Edit: 'edit',
  MultiEdit: 'edits',
  NotebookEdit: 'edit',
  Agent: 'prompt',
  Task: 'prompt',
};
const looks: Record<string, string> = { completed: 'done', failed: 'failed' };
const refusals = /^(?:The user (?:said no|doesn't want to)|You said: )/;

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
  private pictures = 0;
  private doing = '';
  private writing?: number;
  private task?: Task;
  private drawn = false;

  constructor(id: string, name: string, at: StepPlace) {
    this.name = name;
    this.at = at;
    this.el = h('div', { class: name === 'AskUserQuestion' ? 'step tool running asks' : 'step tool running' });
    this.action = h('button', { class: 'step-action', click: () => ((this.action.disabled = true), at.toBackground(id)) }, 'Run in background');
    this.action.hidden = true;
    this.head.addEventListener('click', () => {
      if (this.output !== undefined && name === 'Read' && this.is('done')) return;
      if (setOpen(this.el)) this.fill();
    });
    this.head.ariaExpanded = 'false';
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

  get commandFiles(): { changedFiles?: string[]; createdFiles?: string[]; deletedFiles?: string[] } {
    return this.result?.bashEditDiff ?? {};
  }

  get agentEdits(): boolean {
    return this.isAgent && !!this.result?.toolsUsed?.some((name: string) => ['Edit', 'MultiEdit', 'Write', 'NotebookEdit'].includes(name));
  }

  get inBackground(): boolean {
    return !!(this.result?.backgroundTaskId || this.result?.isAsync);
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
    if (this.inBackground) this.el.classList.add(looks[status] ?? 'stopped');
  }

  report(text: string): void {
    if (!this.result?.isAsync || !text) return;
    this.output = text;
    this.describe();
  }

  resized(): void {
    if (this.is('open') && this.detail.querySelector('.diff')) this.fill();
  }

  complete(part: CliEvent, result?: CliEvent): void {
    const output = refusalText(resultText(part.content).replace(/^<tool_use_error>([\s\S]*)<\/tool_use_error>$/, '$1'));
    this.output = result?.isAsync ? '' : output;
    this.writing = undefined;
    this.live.replaceChildren();
    this.result = result;
    const pictures = picturesIn(part.content);
    this.pictures = pictures.length;
    if (isOpinion(this.name)) this.live.append(opinionView(output));
    else if (isMcp(this.name) && (output || !pictures.length)) this.live.append(resultView(output, !!problemsOf(this.name, output)));
    if (pictures.length) this.live.append(h('div', { class: 'pictures' }, ...pictures.map(thumbnail)));
    this.doing = '';
    this.el.classList.remove('running');
    this.el.classList.add(part.is_error ? this.failedLook : 'done');
    if (this.inBackground) this.markBackground();
    if (!this.at.loading()) this.el.classList.add('landed');
    setOpen(this.el, this.is('open') || this.opensItself(!!part.is_error));
    if (this.name === 'Read' && this.is('done')) this.head.ariaExpanded = null;
    this.describe();
  }

  private get failedLook(): string {
    return refusals.test(this.output ?? '') ? 'stopped' : 'failed';
  }

  private opensItself(failed: boolean): boolean {
    if (this.result?.answers) return true;
    if (this.isCommand && (this.is('failed') || this.inBackground || (!failed && backgroundId(this.output ?? '')))) return true;
    if (failed || isPlanFile(this.input.file_path)) return false;
    const changed = this.hunks.reduce((sum, hunk) => sum + hunk.lines.length, 0);
    return changed > 0 && changed <= longestOpenDiff;
  }

  private markBackground(): void {
    if (this.output === undefined || !this.inBackground) return;
    const status = this.task?.status;
    this.el.classList.toggle('background', status === 'running');
    this.el.classList.toggle('done', status === 'completed');
    this.el.classList.toggle('failed', status === 'failed');
    this.el.classList.toggle('stopped', status === 'stopped');
  }

  private get canMove(): boolean {
    return this.output === undefined && this.task?.type === 'local_bash' && this.task.status === 'running' && !this.task.background;
  }

  private describe(): void {
    const summary = summarize(this.name, this.input);
    const waiting = this.writing !== undefined;
    this.el.classList.toggle('writing', waiting);
    this.action.hidden = !this.canMove;
    this.head.replaceChildren(this.title(summary, waiting), this.count);
    if (waiting) {
      this.count.replaceChildren(this.writing! > 1 ? `${this.writing} lines so far` : '');
      return;
    }
    const opens = this.is('done') && !!summary.opens;
    const plain = this.isAgent || opens || (this.is('done') && this.name === 'Read');
    this.count.classList.toggle('opens', opens);
    this.count.replaceChildren(...this.outcome(summary), ...(plain ? [] : [icon('right', 12)]));
    this.drawn = false;
    if (this.is('open')) this.fill();
  }

  private title(summary: Summary, waiting: boolean): HTMLElement {
    const name = summary.name && h('span', { class: 'tool-name' }, summary.name, isMcp(this.name) && ' ·');
    const rest = waiting ? [] : [...this.about(summary), this.isAgent && icon('right', 12)];
    return h('span', { class: 'step-title' }, name, ' ', this.label(summary, waiting), ...rest);
  }

  private label(summary: Summary, waiting: boolean): HTMLElement {
    const target = summary.link ?? summary.path;
    if (waiting) return h('strong', {}, `Writing the ${written[this.name]}…`);
    const open = (event: MouseEvent): void => {
      event.stopPropagation();
      event.preventDefault();
      openTarget(target!);
    };
    if (target) return h('a', { class: 'file', title: target, click: open }, summary.text);
    return h(summary.code ? 'code' : 'strong', {}, summary.text);
  }

  private about(summary: Summary): Child[] {
    const root = this.at.folder();
    const within = summary.within && relativePath(summary.within, root);
    const folder = summary.path && folderOf(summary.path, root);
    return [
      summary.about && h('span', { class: 'about' }, summary.about),
      within && h('span', { class: 'about' }, `(in ${within})`),
      folder && h('span', { class: 'folder' }, folder),
    ];
  }

  private outcome(summary: Summary): (string | Node)[] {
    const mcp = isMcp(this.name);
    const problems = mcp && this.is('done') ? problemsOf(this.name, this.output ?? '') : null;
    const state = this.state(summary);
    if (problems) return [...state, ...problemCount(problems)];
    return mcp ? [...state, 'Request'] : state;
  }

  private state(summary: Summary): (string | Node)[] {
    if (this.doing) return [h('span', { class: 'doing' }, this.doing)];
    if (this.is('failed')) {
      const code = exitCode(this.output ?? '');
      return [h('span', { class: 'badge bad' }, code ? `Exit code ${code}` : 'Failed')];
    }
    if (this.is('background')) return [h('span', { class: 'badge' }, 'Running')];
    if (this.is('stopped')) return ['Stopped'];
    return this.inBackground ? [] : this.finished(summary);
  }

  private finished(summary: Summary): (string | Node)[] {
    const { hunks, output } = this;
    if (hunks.length) {
      const { added, removed } = changeCount(hunks);
      const plus = added ? [h('span', { class: 'added' }, `+${added}`)] : [];
      return removed ? [...plus, h('span', { class: 'removed' }, `−${removed}`)] : plus;
    }
    if (output === undefined || (this.pictures && !output)) return [];
    if (summary.done !== undefined) return [summary.done];
    if (this.isAgent || isMcp(this.name)) return [];
    const lines = output ? output.replace(/\n$/, '').split('\n').length : 0;
    return [countOf(this.result) ?? (lines === 1 ? '1 line' : `${lines} lines`)];
  }

  private fill(): void {
    this.detail.replaceChildren(...this.content());
    this.drawn = true;
  }

  drawFor(query: string): number {
    if (this.is('done') && this.name === 'Read') return 0;
    const lines = this.hunks.flatMap((hunk) => hunk.lines);
    const count = matches([JSON.stringify(this.input), wordsIn(this.input), ...lines, this.output].join('\n'), query).length;
    if (!count) return 0;
    if (!this.drawn) this.fill();
    peek(this.el);
    return count;
  }

  private content(): Node[] {
    const { input, output } = this;
    if (this.result?.answers) return [answersView(input, this.result.answers)];
    if (this.isAgent) return [agentView(String(input.prompt ?? ''), output)];
    if (isMcp(this.name)) return [block('IN', JSON.stringify(input, null, 2))];
    const command = typeof input.command === 'string' ? input.command : '';
    return command && this.isCommand ? this.commandContent(command) : this.plainContent(command);
  }

  private commandContent(command: string): Node[] {
    const { output, task } = this;
    return commandBox({
      command,
      power: this.name === 'PowerShell',
      folder: this.at.folder().split(/[\\/]/).filter(Boolean).pop() ?? '',
      output,
      failed: this.is('failed'),
      moved: !!this.result?.backgroundedByUser,
      running: task?.status === 'running',
      open: task && (() => openTask(task.id)),
    });
  }

  private plainContent(command: string): Node[] {
    const { hunks, input, output } = this;
    const look = { later: this.at.loading(), width: this.at.width() || 400, split: this.at.wide() };
    const said = hunks.length ? diff(hunks, summarize(this.name, input).path, look) : block('IN', command || JSON.stringify(input, null, 2));
    const answered = output !== undefined && (!hunks.length || this.is('failed'));
    return answered ? [said, block('OUT', output || '(no output)')] : [said];
  }
}

const problemCount = ({ errors, warnings, ended }: Problems): HTMLElement[] => {
  const some = (count: number, kind: 'error' | 'warning'): HTMLElement | null =>
    count ? h('span', { class: `problem ${kind}` }, `${count} ${kind}${count === 1 ? '' : 's'}`) : null;
  const end = ended && !(ended === 'Build failed' && errors) ? h('span', {}, ended) : null;
  const found = [end, some(errors, 'error'), some(warnings, 'warning')].filter((part) => part !== null);
  return found.length ? found : [h('span', {}, 'No errors')];
};

function countOf(result?: CliEvent): string | undefined {
  const said = (count: number, what: string): string => `${count.toLocaleString()} ${what}${count === 1 ? '' : 's'}`;
  if (typeof result?.numFiles !== 'number') return;
  if (result.mode === 'content') return typeof result.numLines === 'number' ? said(result.numLines, 'line') : undefined;
  if (result.mode === 'count') return typeof result.numMatches === 'number' ? said(result.numMatches, 'match').replace('matchs', 'matches') : undefined;
  return said(result.numFiles, 'file');
}

export function changedIn(steps: Step[]): number {
  const key = (path: unknown): string => String(path).replaceAll('\\', '/').toLowerCase();
  const files = new Set<string>();
  const fresh = new Set<string>();
  for (const step of steps) {
    const { changedFiles = [], createdFiles = [], deletedFiles = [] } = step.commandFiles;
    if (step.changedFile) files.add(key(step.input.file_path));
    for (const path of createdFiles) fresh.add(key(path));
    for (const path of changedFiles) files.add(key(path));
    for (const path of deletedFiles) if (fresh.has(key(path))) files.delete(key(path));
  }
  return files.size;
}
