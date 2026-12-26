import { tokensText } from './context.ts';
import { dialogName, redrawDialog, row, showDialog } from '../ui/dialog.ts';
import { h, spanText, type Child } from '../ui/dom.ts';
import { post, type CliEvent } from '../host.ts';
import { icon } from '../ui/icons.ts';

export interface Task {
  id: string;
  tool: string;
  type: string;
  agent: string;
  title: string;
  prompt: string;
  background: boolean;
  ambient: boolean;
  status: 'running' | 'completed' | 'failed' | 'stopped';
  started: number;
  ended: number;
  doing: string;
  tokens: number;
  uses: number;
  summary: string;
  stopping: boolean;
}

export const map = {
  main: () => ({ title: '', detail: '', busy: false }),
  command: (_tool: string): string => '',
  changed: (_task: Task): void => {},
  live: (_tool: string, _text: string): void => {},
};

const tasks = new Map<string, Task>();
const endings: Record<string, Task['status']> = { completed: 'completed', failed: 'failed', killed: 'stopped', stopped: 'stopped' };
const statusNames = { running: 'Running', completed: 'Finished', failed: 'Failed', stopped: 'Stopped' };
let shown = '';
let output: { text: string; cut: boolean; error?: string } | null = null;
let outputOpen = true;
let asking = false;
const listening = new Set<string>();

export const clearTasks = (): void => {
  tasks.clear();
  listening.clear();
  redraw();
};
export const activeTasks = (): Task[] => [...tasks.values()].filter((t) => t.status === 'running' && !t.ambient && (t.background || t.type === 'local_agent'));
export const backgroundTasks = (): Task[] => activeTasks().filter((t) => t.background);
const isShell = (task: Task): boolean => task.type !== 'local_agent' && task.type !== 'local_workflow';

function add(event: CliEvent): Task {
  const task: Task = {
    id: event.task_id,
    tool: event.tool_use_id ?? '',
    type: event.task_type ?? '',
    agent: event.subagent_type ?? '',
    title: event.description || 'Task',
    prompt: event.prompt ?? '',
    background: !!event.is_backgrounded,
    ambient: !!event.ambient,
    status: 'running',
    started: Date.now(),
    ended: 0,
    doing: '',
    tokens: 0,
    uses: 0,
    summary: '',
    stopping: false,
  };
  tasks.set(task.id, task);
  return task;
}

function end(task: Task, status: Task['status']): void {
  task.status = status;
  task.ended ||= Date.now();
  map.changed(task);
}

function onList(live: CliEvent[]): void {
  for (const item of live) {
    const task = tasks.get(item.task_id) ?? add(item);
    task.background = true;
    task.ambient = !!item.ambient;
    map.changed(task);
  }
  const listed = new Set(live.map((item) => item.task_id));
  for (const task of tasks.values()) if (task.background && task.status === 'running' && !listed.has(task.id)) end(task, 'completed');
  redraw();
}

function start(event: CliEvent): Task {
  const earlier = tasks.get(event.task_id);
  const task = add(event);
  task.prompt ||= earlier?.prompt ?? '';
  return task;
}

const updates: Record<string, (task: Task, event: CliEvent) => void> = {
  task_updated: (task, { patch = {} }) => {
    if (patch.is_backgrounded !== undefined) task.background = patch.is_backgrounded;
    if (patch.description) task.title = patch.description;
    if (endings[patch.status]) end(task, endings[patch.status]!);
  },
  task_progress: (task, event) => {
    task.doing = event.summary || event.description || '';
  },
  task_notification: (task, event) => {
    end(task, endings[event.status] ?? 'completed');
    task.summary = event.summary ?? '';
    if (event.duration_ms) task.ended = task.started + event.duration_ms;
    if (shown === task.id) askOutput();
  },
};

export function trackTask(event: CliEvent): Task | undefined {
  if (event.subtype === 'background_tasks_changed') {
    onList(event.tasks ?? []);
    return undefined;
  }
  const task = event.subtype === 'task_started' ? start(event) : tasks.get(event.task_id);
  if (!task) return undefined;
  if (event.usage) {
    task.tokens = event.usage.total_tokens ?? 0;
    task.uses = event.usage.tool_uses ?? 0;
  }
  updates[event.subtype]?.(task, event);
  map.changed(task);
  redraw();
  return task;
}

export function endForeground(): void {
  for (const task of tasks.values()) if (!task.background && task.status === 'running') end(task, 'completed');
  redraw();
}

function redraw(): void {
  if (dialogName() === 'agent-map') redrawDialog('agent-map');
  else if (dialogName() === 'agent') redrawDialog('agent');
}

const dot = (running: boolean): HTMLElement => h('span', { class: running ? 'task-dot live' : 'task-dot' }, running && icon('task', 14));
const kind = (task: Task): string => {
  if (task.type === 'local_agent') return task.agent || 'agent';
  return task.type.replace(/^local_/, '').replace(/^bash$|^$/, 'shell').replace(/_/g, ' ');
};
const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

function elapsed(task: Task): HTMLElement {
  const el = h('span', {}, spanText((task.ended || Date.now()) - task.started));
  if (!task.ended) el.dataset.since = String(task.started);
  return el;
}

function chevron(): HTMLElement {
  return h('span', { class: 'dialog-side' }, icon('right', 14));
}

function group(title: string, items: Task[]): Child[] {
  if (!items.length) return [];
  const about = (task: Task): string => `${kind(task)}${task.doing ? ` · ${task.doing}` : ''}`;
  const rows = items.map((task) => entry(task.id, task.title, about(task), true, () => openTask(task.id), elapsed(task)));
  return [h('div', { class: 'dialog-sub map-title' }, title), ...rows];
}

export function openMap(): void {
  shown = '';
  showDialog({
    name: 'agent-map',
    title: 'Agent map',
    draw: () => {
      const main = map.main();
      const live = activeTasks();
      const agents = live.filter((t) => !isShell(t));
      const shells = live.filter(isShell);
      return [
        entry('main', main.title, `Main agent · ${main.detail}`, main.busy, openMain),
        live.length > 0 && h('div', { class: 'map-line' }),
        ...group(count(agents.length, 'subagent'), agents),
        ...group(count(shells.length, 'background task'), shells),
      ];
    },
  });
}

function entry(key: string, title: string, detail: string, running: boolean, run: () => void, side?: HTMLElement): HTMLElement {
  const el = row(key, h('strong', {}, title), detail, h('span', { class: 'dialog-side' }, side, chevron()), run);
  el.prepend(dot(running));
  return el;
}

function openMain(): void {
  const main = map.main();
  shown = '';
  showDialog({
    name: 'agent',
    title: main.title,
    back: openMap,
    mark: () => dot(map.main().busy),
    draw: () => {
      const { busy, detail } = map.main();
      return [h('div', { class: 'task-state' }, h('strong', {}, busy ? 'Working' : 'Idle'), ` · ${detail}`)];
    },
  });
}

export function openTask(id: string): void {
  const first = tasks.get(id);
  if (!first) return;
  shown = id;
  output = null;
  asking = false;
  showDialog({
    name: 'agent',
    title: first.title,
    back: openMap,
    mark: () => dot(tasks.get(id)?.status === 'running'),
    draw: () => drawTask(tasks.get(id) ?? first),
  });
  askOutput();
}

function drawTask(task: Task): Child[] {
  const running = task.status === 'running';
  return [
    taskState(task),
    ...(isShell(task) ? shellParts(task) : agentParts(task, running)),
    !running && task.summary && h('div', { class: 'task-state' }, task.summary),
    ...(isShell(task) ? outputParts() : []),
    running && h('div', { class: 'task-end' }, stopButton(task)),
  ];
}

function taskState(task: Task): HTMLElement {
  const tokens = task.tokens > 0 && `${tokensText(task.tokens)} tokens`;
  const details = [tokens, task.uses > 0 && count(task.uses, 'tool use')].filter(Boolean).join(' · ');
  const status = h('strong', { class: task.status }, statusNames[task.status]);
  return h('div', { class: 'task-state' }, status, ` · ${kind(task)} · `, elapsed(task), details && ` · ${details}`);
}

function shellParts(task: Task): Child[] {
  const command = map.command(task.tool) || task.prompt;
  return [command && h('div', { class: 'task-code command' }, h('span', { class: 'prompt' }, '$ '), command)];
}

function agentParts(task: Task, running: boolean): Child[] {
  const prompt = task.prompt ? [h('div', { class: 'task-heading' }, 'Prompt'), h('div', { class: 'task-code' }, task.prompt)] : [];
  return [...prompt, running && task.doing && h('div', { class: 'task-state' }, task.doing)];
}

function stopButton(task: Task): HTMLElement {
  const stop = h('button', { class: 'dialog-button', click: () => stopTask(task) }, task.stopping ? 'Stopping…' : 'Stop');
  stop.disabled = task.stopping;
  stop.dataset.key = 'stop';
  return stop;
}

function outputParts(): Child[] {
  const flip = (): void => {
    outputOpen = !outputOpen;
    redraw();
    if (outputOpen) askOutput();
  };
  const toggle = h('button', { class: 'task-heading', click: flip }, 'Output', icon(outputOpen ? 'down' : 'right', 12));
  toggle.dataset.key = 'output';
  toggle.setAttribute('aria-expanded', String(outputOpen));
  return [toggle, outputOpen && outputBox()];
}

function outputNote(): string {
  if (output?.error) return `Could not read the output. ${output.error}`;
  if (!output) return 'Loading…';
  return output.text ? '' : 'No output yet';
}

const atEnd = (box: HTMLElement): boolean => box.scrollHeight - box.scrollTop - box.clientHeight < 20;

function outputBox(): HTMLElement {
  const old = document.querySelector<HTMLElement>('.task-code.output');
  const kept = old && !atEnd(old) ? old.scrollTop : null;
  const box = h('div', { class: 'task-code output' });
  fill(box);
  requestAnimationFrame(() => (box.scrollTop = kept ?? box.scrollHeight));
  return box;
}

function fill(box: HTMLElement): void {
  const text = outputNote();
  box.classList.toggle('empty', !!text);
  box.textContent = text || `${output?.cut ? 'Only the end of the output is shown.\n' : ''}${output!.text}`;
}

function askOutput(): void {
  const task = tasks.get(shown);
  if (!task || !isShell(task) || !outputOpen) return;
  asking = true;
  post({ kind: 'taskOutput', id: shown });
}

export function onTaskOutput(data: CliEvent, error?: string): void {
  asking = false;
  if (!shown || (data.task_id && data.task_id !== shown)) return;
  output = error ? { text: output?.text ?? '', cut: false, error } : { text: String(data.output ?? ''), cut: !!data.truncated };
  const box = document.querySelector<HTMLElement>('.task-code.output');
  if (!box) return;
  const follow = atEnd(box);
  fill(box);
  if (follow) box.scrollTop = box.scrollHeight;
}

function stopTask(task: Task): void {
  task.stopping = true;
  post({ kind: 'stopTask', id: task.id });
  redraw();
}

export function onStopFailed(): void {
  for (const task of tasks.values()) task.stopping = false;
  redraw();
}

export function onLiveOutput(data: CliEvent, error?: string): void {
  if (error) return listening.clear();
  listening.delete(data.task_id);
  const task = tasks.get(data.task_id);
  if (task && isForegroundShell(task)) map.live(task.tool, String(data.output ?? ''));
}

const isForegroundShell = (task: Task): boolean => task.status === 'running' && !task.background && task.type === 'local_bash';

setInterval(() => {
  for (const task of tasks.values()) {
    if (!isForegroundShell(task) || listening.has(task.id)) continue;
    listening.add(task.id);
    post({ kind: 'liveOutput', id: task.id });
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-since]')) el.textContent = spanText(Date.now() - Number(el.dataset.since));
  if (dialogName() === 'agent' && shown && !asking && tasks.get(shown)?.status === 'running') askOutput();
}, 1000);
