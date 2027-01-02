import { type Message } from '../chat/attachments.ts';
import { rememberSession } from '../chat/kept.ts';
import { retryText } from '../chat/retry.ts';
import { type ChatState, post } from '../host.ts';
import { byId, h, spanText, tokensText } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { say } from '../ui/say.ts';
import { draft, drafts, drawChips, drawDirection, drawTint, openSessionId, suggestion } from './draft.ts';
import { drawPerch, stir } from './idle.ts';
import { attached, effortNames, model, modelName, modes, preferences, requests, state } from './state.ts';
import { cards, composer, consult, input, modeButton, pill, send, title, transcript, working } from './view.ts';

const words = 'Thinking Working Pondering Reading Sketching Connecting Weighing Untangling Assembling Polishing Exploring Piecing'.split(' ');
const clock = byId('clock');

export function drawPlace({ editor, docked }: { editor: boolean; docked: boolean }): void {
  document.body.classList.toggle('docked', docked);
  state.inEditorArea = editor;
  const button = byId('place');
  button.hidden = false;
  button.replaceChildren(icon(editor ? 'shrink' : 'expand'));
  button.dataset.tip = editor ? 'Move back to the side' : 'Open in the editor area';
  button.setAttribute('aria-label', button.dataset.tip);
}

export function drawActive(): void {
  const { active } = state;
  const button = byId('active');
  button.hidden = !active || !state.ready || state.away;
  if (!active) return;
  const on = preferences.share !== false;
  const count = active.from ? active.to! - active.from + 1 : 0;
  const text = count ? `${count} ${count === 1 ? 'line' : 'lines'} selected` : active.name;
  const place = count ? `${active.name}:${active.from}${count > 1 ? `-${active.to}` : ''}` : active.name;
  button.replaceChildren(icon(on ? 'eye' : 'hidden', 14), h('span', {}, text));
  button.classList.toggle('off', !on);
  button.setAttribute('aria-pressed', String(on));
  button.setAttribute('aria-label', `Share ${place} with Claude`);
  button.dataset.tip = on ? `Claude sees ${place} with your next message` : `Claude does not see ${place}`;
  button.dataset.hint = on ? 'Click to stop sharing the open file and selection.' : 'Click to share the open file and selection.';
}

export function setDraft({ text, files }: Message): void {
  input.value = text;
  attached.splice(0, attached.length, ...files);
  render();
}

function drawPill(): void {
  const showEffort = !!model()?.supportedEffortLevels && !!state.effort;
  const effort = showEffort ? [h('span', { class: 'effort' }, effortNames[state.effort] ?? state.effort)] : [];
  pill.replaceChildren(h('span', {}, modelName()), ...effort);
}

function drawMode(): void {
  const mode = modes.find((m) => m.value === state.mode) ?? modes[0]!;
  composer.dataset.mode = mode.value;
  modeButton.dataset.tip = `${mode.detail} (Shift+Tab)`;
  if (modeButton.dataset.shown === mode.value) return;
  const symbol = icon(mode.icon);
  if (modeButton.dataset.shown) symbol.classList.add('swap');
  modeButton.dataset.shown = mode.value;
  modeButton.replaceChildren(symbol, mode.label);
}

const remoteLabels = { '': 'Remote Control', starting: 'Connecting…', on: 'Remote Control', stopping: 'Turning off…' };

function drawRemote(): void {
  const button = byId('remote');
  const { remote, remoteAllowed } = state;
  button.hidden = !state.ready || state.away;
  button.dataset.tip = remote === 'on' ? 'This session is also on claude.ai/code' : 'Continue this session from claude.ai/code or your phone';
  const shown = remoteAllowed ? remote : 'locked';
  if (button.dataset.shown === shown) return;
  button.dataset.shown = shown;
  button.ariaLabel = remote === 'on' ? 'Remote Control is on' : remoteLabels[remote];
  button.replaceChildren(icon(remoteAllowed ? 'globe' : 'lock', 14), h('span', {}, remoteLabels[remote]));
}

function drawConsult(): void {
  const button = byId('consult');
  button.hidden = !preferences.consult?.on || !state.ready || state.away;
  button.classList.toggle('on', state.consultSelf);
  button.querySelector('.switch')?.classList.toggle('on', state.consultSelf);
  button.ariaPressed = String(state.consultSelf);
  button.dataset.tip = state.consultSelf ? 'Claude can suggest a consult in this chat' : 'Let Claude suggest a consult in this chat';
}

function placeholder(): string {
  if (state.away) return 'Open in a terminal';
  return state.busy ? 'Queue another message…' : 'Ask Claude';
}

function drawInput(): void {
  const suggested = suggestion();
  const ghost = byId('suggestion');
  ghost.hidden = !suggested;
  ghost.querySelector('span')!.textContent = suggested;
  input.ariaDescription = suggested ? `Suggestion: ${suggested}. Press Tab to use it.` : null;
  input.placeholder = suggested ? '' : placeholder();
  input.disabled = !state.ready || state.away;
}

function drawSend(): void {
  const typed = !!input.value.trim();
  const stop = state.busy && !typed;
  const symbol = stop ? 'stop' : 'send';
  if (send.dataset.shown !== symbol) {
    send.dataset.shown = symbol;
    send.replaceChildren(icon(symbol));
    send.firstElementChild!.classList.add('swap');
  }
  const label = state.busy ? 'Queue message' : 'Send message';
  send.ariaLabel = send.dataset.tip = stop ? 'Stop' : label;
  send.disabled = !state.ready || state.away || (!stop && !typed);
}

let told = '';
function tellSession(): void {
  const id = openSessionId();
  if (id === told) return;
  told = id;
  post({ kind: 'sessionShown', id });
}

function chatState(): ChatState {
  if (requests.size) return 'needs';
  return state.busy ? 'working' : state.ended;
}

let toldState = '';
function tellState(): void {
  if (!document.hidden) state.ended = '';
  const now = { state: chatState(), title: state.title };
  if (toldState === JSON.stringify(now)) return;
  toldState = JSON.stringify(now);
  post({ kind: 'chatState', ...now });
}

let saidBusy = false;
function sayBusy(): void {
  if (state.busy && !saidBusy) say('Claude is working.');
  saidBusy = state.busy;
}

export function render(): void {
  drawDirection();
  drawTint();
  if (state.ready && state.folder) {
    drafts.save(state.folder, openSessionId(), { ...draft(), cursor: input.selectionStart });
    if (state.sessionId && !transcript.empty) rememberSession(state.folder, state.sessionId);
    tellSession();
  }
  tellState();
  sayBusy();
  drawActive();
  drawConsult();
  drawChips(setDraft);
  title.textContent = state.title || 'New session';
  byId('welcome').hidden = !transcript.empty || !state.ready;
  byId('wordmark').dataset.tip = state.folder ?? '';
  if (state.busy || cards.firstChild) stir();
  drawPerch();
  drawPill();
  drawRemote();
  drawMode();
  drawInput();
  drawSend();
  working.hidden = !state.busy || requests.size > 0;
  if (!state.busy) {
    state.word = '';
    state.retry = null;
  }
  drawTime();
}

export function drawTime(): void {
  consult.tick();
  if (state.busy) {
    const seconds = Math.floor((Date.now() - state.since) / 1000);
    const tokens = state.thinkingTokens ? ` · ${tokensText(state.thinkingTokens)} tokens` : '';
    const passed = `${spanText(seconds * 1000)}${state.thinking ? ` · thinking${tokens}` : ''}`;
    working.querySelector('.seconds')!.textContent = state.retry ? retryText(state.retry, Date.now()) : passed;
    const next = state.retry ? state.retry.reason : words[Math.floor(state.since / 1000 + seconds / 5) % words.length]!;
    if (next !== state.word) {
      state.word = next;
      const word = h('span', { class: 'word new' }, state.retry ? next : `${next}…`);
      working.querySelector('.word')!.replaceWith(word);
    }
  }
  const fresh = state.cacheEnds > Date.now();
  const left = state.busy ? state.cacheMinutes : Math.ceil((state.cacheEnds - Date.now()) / 60_000);
  clock.hidden = !fresh;
  pill.dataset.hint = clock.dataset.tip = clock.ariaLabel = fresh ? `Prompt cache expires in about ${left} min.` : '';
  clock.replaceChildren(icon('clock'), `${left}m`);
}
