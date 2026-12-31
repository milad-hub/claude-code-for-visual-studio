import { type CliEvent, post } from '../host.ts';
import { endForeground } from '../panels/tasks.ts';
import { drawTasks } from './meters.ts';
import { clearRequests, drawCards } from './requests.ts';
import { forgetSameFiles } from './same-file.ts';
import { modes, preferences, state } from './state.ts';
import { transcript } from './view.ts';

export function start(resume?: string, reopened = false, keepsMode = !!resume && !reopened): void {
  state.alive = true;
  state.run = -1;
  const { browser, fork, mode, rewindTo } = state;
  post({
    kind: 'start',
    ...preferences,
    ...(preferences.consult && { consult: { ...preferences.consult, self: state.consultSelf } }),
    ...(browser && { browser }),
    ...(keepsMode && modes.some((m) => m.value === mode) && { mode }),
    ...(resume && { resume, ...(reopened && { reopened }), ...(fork && { fork }), ...(rewindTo && { rewindTo }) }),
  });
}

export function settle(result?: CliEvent): void {
  state.busy = false;
  forgetSameFiles();
  endForeground();
  drawTasks();
  transcript.finish(result);
  clearRequests();
  drawCards();
}

export function askTitle(): void {
  if (!state.sessionId || transcript.rewindable.length !== 1 || Date.now() - state.titleAsked < 3000) return;
  state.titleAsked = Date.now();
  post({ kind: 'title', id: state.sessionId });
}

export function tellEnd(failed: boolean): void {
  state.ended = failed ? 'error' : 'done';
  callUser(state.ended || 'done');
}

export function callUser(why: 'needs' | 'done' | 'error'): void {
  const flash = preferences.flash !== false;
  const notify = !!preferences.notify;
  if (flash || notify) post({ kind: 'attention', why, flash, notify });
}

export function trackCache(usage: CliEvent | undefined, at = Date.now()): void {
  if (!usage) return;
  if (usage.cache_creation?.ephemeral_1h_input_tokens) state.cacheMinutes = 60;
  else if (usage.cache_creation?.ephemeral_5m_input_tokens) state.cacheMinutes = 5;
  if (state.cacheMinutes) state.cacheEnds = at + state.cacheMinutes * 60_000;
}
