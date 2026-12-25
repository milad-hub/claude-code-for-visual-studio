import { retryOf } from '../chat/retry.ts';
import { type CliEvent, post } from '../host.ts';
import { findLimit } from '../panels/limits.ts';
import { trackTask } from '../panels/tasks.ts';
import { drawLimit, drawTasks } from './meters.ts';
import { giveBack, onRead, onTurnStarted, runQueue } from './queue.ts';
import { render } from './render.ts';
import { onReply } from './replies.ts';
import { drawCards } from './requests.ts';
import { previewRewind } from './rewind.ts';
import { drawJump, nearBottom, scrollDown } from './scroll.ts';
import { askTitle, settle } from './session.ts';
import { preferences, queue, requests, state } from './state.ts';
import { transcript } from './view.ts';

export function onCli(event: CliEvent): void {
  if (event.type === 'control_response') return onReply(event.response);
  if (event.type === 'control_request') {
    requests.set(event.request_id, event.request);
    if (event.request.tool_name === 'ExitPlanMode') transcript.learn(event.request.tool_use_id, event.request.input ?? {});
    askTitle();
    drawCards();
    render();
    return callUser();
  }
  if (event.type === 'control_cancel_request') {
    requests.delete(event.request_id);
    drawCards();
    render();
    return;
  }
  if (event.type === 'user' && event.isReplay) return onRead(event.uuid);
  if (state.between && !event.parent_tool_use_id && (/^(?:stream_event|assistant|result)$/.test(event.type) || event.subtype === 'compact_boundary')) onTurnStarted();
  if (event.type === 'prompt_suggestion') {
    state.suggestion = state.busy || typeof event.suggestion !== 'string' ? '' : event.suggestion.trim();
    return render();
  }
  trackThinking(event);
  if (event.subtype === 'api_retry') state.retry = retryOf(event, Date.now());
  else if (/^(?:stream_event|assistant|result)$/.test(event.type) && !event.parent_tool_use_id) state.retry = null;
  const follow = nearBottom();
  if (event.type === 'rate_limit_event') drawLimit(findLimit(event.rate_limit_info));
  if (event.type === 'system') {
    if (String(event.subtype).includes('task')) onTask(event);
    if (event.session_id && state.fork && event.session_id !== state.sessionId) {
      state.fork = false;
      state.rewindTo = '';
    }
    if (event.session_id) state.sessionId = event.session_id;
    if (event.permissionMode && event.permissionMode !== state.mode) state.mode = event.permissionMode;
  }
  if (event.type === 'assistant') state.rewindTo = '';
  if (event.type === 'assistant' && !event.parent_tool_use_id) {
    trackCache(event.message?.usage);
    if (state.mode === 'plan') state.planModel = event.message?.model ?? '';
    askTitle();
  }
  transcript.handle(event);
  if (event.subtype === 'model_refusal_fallback' || event.subtype === 'model_refusal_no_fallback') onFlagged(event);
  if (event.type === 'result') onResult(event);
  render();
  if (follow) scrollDown();
  drawJump(!follow && event.type === 'assistant' && !event.parent_tool_use_id);
}

function trackThinking(event: CliEvent): void {
  if (event.parent_tool_use_id) return;
  const step = event.type === 'stream_event' ? event.event : undefined;
  if (step?.type === 'message_start' && !state.busy) {
    state.busy = true;
    state.since = Date.now();
    state.suggestion = '';
  }
  if (step?.type === 'content_block_start') {
    state.thinking = step.content_block?.type === 'thinking';
    state.thinkingTokens = 0;
  } else if (step?.type === 'content_block_stop' || event.type === 'assistant' || event.type === 'result') state.thinking = false;
  if (event.subtype === 'thinking_tokens') state.thinkingTokens = event.estimated_tokens ?? 0;
}

function onFlagged(event: CliEvent): void {
  transcript.retract(event.retracted_message_uuids, event.direction === 'retry');
  if (typeof event.content === 'string') transcript.note(event.content);
  post({ kind: 'settings' });
}

function onResult(event: CliEvent): void {
  const ended = state.flaggedEnd;
  const flagged = ended === 'edit' ? transcript.rewindable.at(-1) : undefined;
  state.flaggedEnd = '';
  settle();
  if (event.fast_mode_state) state.fast = event.fast_mode_state === 'on';
  const stopped = state.stopping || String(event.terminal_reason ?? '').startsWith('aborted');
  const failure = String(event.result ?? event.errors?.join('\n') ?? 'The request failed.');
  if (event.is_error && !stopped && failure !== transcript.lastFailure) transcript.failure(failure);
  post({ kind: 'usage' });
  post({ kind: 'context' });
  post({ kind: 'listSessions' });
  if (state.stopping || ended || (stopped && !queue.some((m) => m.sent))) giveBack((m) => !m.sent || (state.stopping && !state.askedStop));
  runQueue();
  if (flagged) previewRewind(flagged, true);
  if (!stopped && !state.busy && !queue.length) callUser();
}

export function callUser(): void {
  if (preferences.flash !== false) post({ kind: 'attention' });
}

function onTask(event: CliEvent): void {
  const task = trackTask(event);
  if (event.subtype === 'task_progress' && event.description) transcript.busyWith(event.tool_use_id, event.description);
  if (event.subtype === 'task_notification') {
    if (task?.background && !task.ambient) transcript.taskEnded(task.title, task.status, task.type === 'local_agent', event.summary ?? '');
    transcript.busyWith(event.tool_use_id, '');
  }
  drawTasks();
}

export function trackCache(usage: CliEvent | undefined, at = Date.now()): void {
  if (!usage) return;
  if (usage.cache_creation?.ephemeral_1h_input_tokens) state.cacheMinutes = 60;
  else if (usage.cache_creation?.ephemeral_5m_input_tokens) state.cacheMinutes = 5;
  if (state.cacheMinutes) state.cacheEnds = at + state.cacheMinutes * 60_000;
}
