import { drawModelNews } from '../chat/welcome.ts';
import { type CliEvent, post } from '../host.ts';
import { onPanelReply } from '../panels/panels.ts';
import { info, redrawPanels } from '../panels/shared.ts';
import { onLiveOutput, onStopFailed, onTaskOutput } from '../panels/tasks.ts';
import { drawChanges } from './changes.ts';
import { onInterrupted, onRecalled } from './deliver.ts';
import { drawContext, onUsage } from './meters.ts';
import { showNotice } from './notice.ts';
import { onRemoteOff, onRemoteOn, onRemoteStart } from './remote.ts';
import { render } from './render.ts';
import { onRewound, showRewind } from './rewind.ts';
import { model, preferences, queue, type SlashCommand, state } from './state.ts';
import { aside, menu, transcript } from './view.ts';

type Handler = (data: CliEvent, error: string | undefined, number: number) => void;

const changesSettings = new Set(['setModel', 'setEffort', 'setSwitchOnFlag', 'setUltracode', 'setOutputStyle']);
const failsQuietly = new Set(['usage', 'settings', 'context']);

const complete: Record<string, Handler> = {
  sideQuestion: (data, error, number) => {
    const failed = error !== undefined || !data.response;
    aside.answer(number, error === undefined ? String(data.response || 'No answer.') : `No answer. ${error}`, failed);
  },
  renameSession: (_, error) => {
    if (error !== undefined) showNotice(`The session was not renamed. ${error}`);
    post({ kind: 'listSessions' });
  },
  remoteOn: onRemoteOn,
  remoteOff: onRemoteOff,
  taskOutput: onTaskOutput,
  liveOutput: onLiveOutput,
  rewindPreview: showRewind,
  rewindFiles: (data, error) => onRewound(error === undefined ? data : { error }),
};

const first: Record<string, Handler> = {
  interrupt: (data) => onInterrupted(data),
  stopTask: (_, error) => error !== undefined && onStopFailed(),
  moveToBackground: () => transcript.offerBackground(),
  cancelQueued: (data, error) => {
    if (error === undefined) onRecalled(data);
    else queue.forEach((message) => delete message.recalled);
    render();
  },
  usage: (_, error) => {
    if (error === undefined) return;
    info.usage = { error };
    redrawPanels();
  },
};

const good: Record<string, (data: CliEvent) => void> = {
  initialize: onInitialized,
  settings: onSettings,
  context: (data) => typeof data.percentage === 'number' && drawContext(data),
  usage: (data) => {
    onUsage(data);
    drawChanges(data.session?.total_lines_added ?? 0, data.session?.total_lines_removed ?? 0);
  },
};

function onInitialized(data: CliEvent): void {
  state.models = data.models ?? [];
  drawModelNews(state.models);
  state.commands = (data.commands ?? []).filter((c: SlashCommand) => !c.name.startsWith('__') && c.name !== 'clear');
  if (data.current_permission_mode) state.mode = data.current_permission_mode === 'manual' ? 'default' : data.current_permission_mode;
  state.fast = data.fast_mode_state === 'on';
  info.account = data.account ?? null;
  state.version = data.claude_code_version ?? '';
  state.styles = data.available_output_styles ?? [];
  state.style = data.output_style ?? 'default';
  state.stylesDir = data.user_output_styles_dir ?? '';
  state.model = preferences.model ?? 'default';
  post({ kind: 'usage' });
  if (state.sessionId) post({ kind: 'context' });
  onRemoteStart(data);
}

function onSettings(data: CliEvent): void {
  const { effort, model: used, ultracode, ultracodeAvailable } = data.applied ?? {};
  state.switchOnFlag = data.switchOnFlag ?? true;
  state.ultracode = ultracode === true;
  state.ultracodeAvailable = ultracodeAvailable === true;
  if (typeof data.outputStyle === 'string') state.style = data.outputStyle;
  if (effort) state.effort = effort;
  if (used && model()?.resolvedModel !== used) state.model = state.models.find((m) => m.resolvedModel === used)?.value ?? state.model;
  menu.refresh();
}

export function onReply(response: CliEvent): void {
  const [kind = '', number] = String(response.request_id).split('-');
  const data = response.response ?? {};
  const error = response.subtype === 'error' ? String(response.error) : undefined;
  if (changesSettings.has(kind)) post({ kind: 'settings' });
  if (complete[kind]) return complete[kind](data, error, Number(number));
  if (onPanelReply(kind, response)) return;
  first[kind]?.(data, error, Number(number));
  if (error !== undefined) {
    if (!failsQuietly.has(kind)) showNotice(error);
    return;
  }
  good[kind]?.(data);
  render();
}
