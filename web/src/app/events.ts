import { retryOf } from '../chat/retry.ts';
import { spokenText } from '../chat/spoken.ts';
import { type CliEvent, post } from '../host.ts';
import { findLimit } from '../panels/limits.ts';
import { trackTask } from '../panels/tasks.ts';
import { say } from '../ui/say.ts';
import { runQueue } from './deliver.ts';
import { drawLimit, drawTasks } from './meters.ts';
import { giveBack, onTurnStarted } from './queue.ts';
import { onBridge, onReplay } from './remote.ts';
import { render } from './render.ts';
import { onReply } from './replies.ts';
import { drawCards, isWritten } from './requests.ts';
import { previewRewind } from './rewind.ts';
import { noteSameFile } from './same-file.ts';
import { drawJump, nearBottom, scrollDown } from './scroll.ts';
import { queue, requests, state } from './state.ts';
import { askTitle, callUser, settle, tellEnd, trackCache } from './turn.ts';
import { transcript } from './view.ts';

const isReplyPart = (event: CliEvent): boolean => !event.parent_tool_use_id && /^(?:stream_event|assistant|result)$/.test(event.type);
const startsTurn = (event: CliEvent): boolean => isReplyPart(event) || (!event.parent_tool_use_id && event.subtype === 'compact_boundary');

const onlyAddsText = (event: CliEvent): boolean => event.event?.delta?.text !== undefined && state.busy && !state.between && !state.retry;

export function onCli(event: CliEvent): void {
  if (onlyAddsText(event)) return transcript.handle(event);
  if (onControl(event)) return;
  if (event.type === 'user' && event.isReplay) return onReplay(event);
  if (state.between && startsTurn(event)) onTurnStarted();
  if (event.type === 'prompt_suggestion') return onSuggestion(event.suggestion);
  trackThinking(event);
  trackRetry(event);
  const follow = nearBottom();
  before[event.type]?.(event);
  transcript.handle(event);
  noteSameFile(event);
  if (/^model_refusal_(?:no_)?fallback$/.test(event.subtype)) onFlagged(event);
  if (event.type === 'result') onResult(event);
  render();
  if (follow) scrollDown();
  drawJump(!follow && event.type === 'assistant' && !event.parent_tool_use_id);
}

function trackRetry(event: CliEvent): void {
  if (event.subtype === 'api_retry') state.retry = retryOf(event, Date.now());
  else if (isReplyPart(event)) state.retry = null;
}

function onSuggestion(text: unknown): void {
  state.suggestion = state.busy || typeof text !== 'string' ? '' : text.trim();
  render();
}

function onControl(event: CliEvent): boolean {
  if (event.type === 'control_response') {
    onReply(event.response);
    return true;
  }
  if (event.type !== 'control_request' && event.type !== 'control_cancel_request') return false;
  if (event.type === 'control_request' && isWritten(event.request)) {
    post({ kind: 'answer', id: event.request_id, allow: true });
    return true;
  }
  if (event.type === 'control_request') {
    requests.set(event.request_id, event.request);
    if (event.request.tool_name === 'ExitPlanMode') transcript.learn(event.request.tool_use_id, event.request.input ?? {});
    askTitle();
  } else requests.delete(event.request_id);
  drawCards();
  render();
  if (event.type === 'control_request') callUser('needs');
  return true;
}

const before: Record<string, (event: CliEvent) => void> = {
  rate_limit_event: (event) => drawLimit(findLimit(event.rate_limit_info)),
  system: onSystem,
  assistant: (event) => {
    state.rewindTo = '';
    if (event.parent_tool_use_id) return;
    trackCache(event.message?.usage);
    if (state.mode === 'plan') state.planModel = event.message?.model ?? '';
    askTitle();
  },
};

function onSystem(event: CliEvent): void {
  if (String(event.subtype).includes('task')) onTask(event);
  if (event.subtype === 'bridge_state') onBridge(event);
  if (event.session_id && state.fork && event.session_id !== state.sessionId) {
    state.fork = false;
    state.rewindTo = '';
  }
  if (event.session_id) state.sessionId = event.session_id;
  if (event.permissionMode) state.mode = event.permissionMode;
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
  settle(event);
  if (event.fast_mode_state) state.fast = event.fast_mode_state === 'on';
  const stopped = state.stopping || String(event.terminal_reason ?? '').startsWith('aborted');
  if (event.is_error && !stopped) onFailure(event);
  say(endText(stopped, !!event.is_error));
  post({ kind: 'usage' });
  post({ kind: 'context' });
  post({ kind: 'listSessions' });
  if (state.stopping || ended || (stopped && !queue.some((m) => m.sent))) giveBack((m) => !m.sent || (state.stopping && !state.askedStop));
  runQueue();
  if (flagged) previewRewind(flagged, true);
  if (!stopped && !state.busy && !queue.length) tellEnd(!!event.is_error);
}

function endText(stopped: boolean, failed: boolean): string {
  if (stopped) return 'Claude stopped.';
  if (failed) return `Error: ${transcript.lastFailure}`;
  const reply = transcript.lastReply;
  return `Claude is done. ${reply ? spokenText(reply) : ''}`;
}

function onFailure(event: CliEvent): void {
  const failure = String(event.result ?? event.errors?.join('\n') ?? 'The request failed.');
  if (failure !== transcript.lastFailure) transcript.failure(failure);
}

function onTask(event: CliEvent): void {
  const task = trackTask(event);
  if (event.subtype === 'task_progress' && event.description) transcript.busyWith(event.tool_use_id, event.description);
  if (event.subtype === 'task_notification') {
    if (event.summary_is_report) transcript.agentReport(event.tool_use_id, String(event.summary ?? ''));
    if (task?.background && !task.ambient) transcript.taskEnded(task.title, task.status, task.type === 'local_agent', event.summary ?? '');
    transcript.busyWith(event.tool_use_id, '');
  }
  drawTasks();
}
