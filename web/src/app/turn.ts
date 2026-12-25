import { type CliEvent, post } from '../host.ts';
import { endForeground } from '../panels/tasks.ts';
import { drawTasks } from './meters.ts';
import { drawCards } from './requests.ts';
import { modes, preferences, requests, state } from './state.ts';
import { transcript } from './view.ts';

export function start(resume?: string, reopened = false): void {
  state.alive = true;
  state.run = -1;
  post({ kind: 'start', ...preferences, ...(state.browser ? { browser: true } : {}), ...(resume ? { resume, ...(reopened ? { reopened } : modes.some((m) => m.value === state.mode) ? { mode: state.mode } : {}) } : {}), ...(resume && state.fork ? { fork: true } : {}), ...(resume && state.rewindTo ? { rewindTo: state.rewindTo } : {}) });
}

export function settle(): void {
  state.busy = false;
  endForeground();
  drawTasks();
  transcript.finish();
  requests.clear();
  drawCards();
}

export function askTitle(): void {
  if (!state.sessionId || transcript.rewindable.length !== 1 || Date.now() - state.titleAsked < 3000) return;
  state.titleAsked = Date.now();
  post({ kind: 'title', id: state.sessionId });
}

export function callUser(): void {
  if (preferences.flash !== false) post({ kind: 'attention' });
}

export function trackCache(usage: CliEvent | undefined, at = Date.now()): void {
  if (!usage) return;
  if (usage.cache_creation?.ephemeral_1h_input_tokens) state.cacheMinutes = 60;
  else if (usage.cache_creation?.ephemeral_5m_input_tokens) state.cacheMinutes = 5;
  if (state.cacheMinutes) state.cacheEnds = at + state.cacheMinutes * 60_000;
}
