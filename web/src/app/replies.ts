import { drawModelNews } from '../chat/welcome.ts';
import { type CliEvent, post } from '../host.ts';
import { onPanelReply } from '../panels/panels.ts';
import { info, redrawPanels } from '../panels/shared.ts';
import { onLiveOutput, onStopFailed, onTaskOutput } from '../panels/tasks.ts';
import { drawChanges } from './changes.ts';
import { updateCommands } from './commands.ts';
import { drawContext, onUsage } from './meters.ts';
import { modelGroups } from './models.ts';
import { showNotice } from './notice.ts';
import { onInterrupted, onRecalled } from './queue.ts';
import { render } from './render.ts';
import { onRewound, showRewind } from './rewind.ts';
import { model, preferences, queue, type SlashCommand, state } from './state.ts';
import { aside, menu, transcript } from './view.ts';

export function onReply(response: CliEvent): void {
  const kind = String(response.request_id).split('-')[0]!;
  const data = response.response ?? {};
  if (kind === 'setModel' || kind === 'setEffort' || kind === 'setSwitchOnFlag' || kind === 'setUltracode' || kind === 'setOutputStyle') post({ kind: 'settings' });
  if (kind === 'sideQuestion') return aside.answer(Number(String(response.request_id).split('-')[1]), response.subtype === 'error' ? `No answer. ${response.error}` : String(data.response || 'No answer.'), response.subtype === 'error' || !data.response);
  if (kind === 'renameSession') {
    if (response.subtype === 'error') showNotice(`The session was not renamed. ${response.error}`);
    return post({ kind: 'listSessions' });
  }
  if (onPanelReply(kind, response)) return;
  if (kind === 'interrupt') onInterrupted(data);
  if (kind === 'taskOutput') return onTaskOutput(data, response.subtype === 'error' ? String(response.error) : undefined);
  if (kind === 'liveOutput') return onLiveOutput(data, response.subtype === 'error' ? String(response.error) : undefined);
  if (kind === 'stopTask' && response.subtype === 'error') onStopFailed();
  if (kind === 'moveToBackground') transcript.offerBackground();
  if (kind === 'cancelQueued') {
    if (response.subtype === 'error') queue.forEach((m) => delete m.recalled);
    else onRecalled(data);
    render();
  }
  if (kind === 'rewindPreview') {
    showRewind(data, response.subtype === 'error' ? String(response.error) : '');
    return;
  }
  if (kind === 'rewindFiles') {
    onRewound(response.subtype === 'error' ? { error: response.error } : data);
    return;
  }
  if (response.subtype === 'error') {
    if (kind !== 'usage' && kind !== 'settings' && kind !== 'context') showNotice(String(response.error));
    if (kind === 'usage') {
      info.usage = { error: String(response.error) };
      redrawPanels();
    }
    return;
  }
  if (kind === 'initialize') {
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
  } else if (kind === 'settings') {
    const applied = data.applied ?? {};
    state.switchOnFlag = data.switchOnFlag ?? true;
    state.ultracode = applied.ultracode === true;
    state.ultracodeAvailable = applied.ultracodeAvailable === true;
    if (typeof data.outputStyle === 'string') state.style = data.outputStyle;
    if (applied.effort) state.effort = applied.effort;
    if (applied.model && model()?.resolvedModel !== applied.model) state.model = state.models.find((m) => m.resolvedModel === applied.model)?.value ?? state.model;
    if (menu.kind === 'commands') updateCommands();
    if (menu.kind === 'model') menu.update(modelGroups());
  } else if (kind === 'context') {
    if (typeof data.percentage === 'number') drawContext(data);
  } else if (kind === 'usage') {
    onUsage(data);
    const added = data.session?.total_lines_added ?? 0;
    const removed = data.session?.total_lines_removed ?? 0;
    drawChanges(added, removed);
  }
  render();
}
