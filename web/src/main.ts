import { bookmarks } from './chat/bookmarks.ts';
import { choiceCard, drawEdited, flaggedCard, isEdit, isFlagged, requestCard, type Choice } from './chat/cards.ts';
import { byId, calm, h, spanText } from './ui/dom.ts';
import { AsidePanel, sideQuestion } from './chat/aside.ts';
import { FindBar } from './chat/find.ts';
import { DraftKeeper, lastSession, onlyChat, readKept, rememberSession } from './chat/kept.ts';
import { formCard, isForm } from './chat/form.ts';
import { listen, post, type CliEvent, type HostMessage, type Session, type TurnChange } from './host.ts';
import { icon, type IconName } from './ui/icons.ts';
import { add, inert, isPicture, join, maxEmbedded, ranged, shares, toCli, token, used, type Attachment, type Message } from './chat/attachments.ts';
import { openTarget } from './ui/markdown.ts';
import { closeDialog, dialogName } from './ui/dialog.ts';
import { openUsage, redrawUsage, tokensText, usage } from './panels/context.ts';
import { activeTasks, backgroundTasks, clearTasks, endForeground, map, onLiveOutput, onStopFailed, onTaskOutput, openMap, trackTask } from './panels/tasks.ts';
import { mascot, perch } from './character/mascot.ts';
import { drawUsageBar } from './panels/usagebar.ts';
import { Menu, type Group, type Item } from './ui/menu.ts';
import { retryOf, retryText, type Retry } from './chat/retry.ts';
import { info, onHostError, onMcpProblems, onPanelReply, onPluginResults, onPlugins, onSaved, onStarted, openOptionsForm, openPanel, openRemote, openStyleForm, redrawPanels, usageLimits } from './panels/panels.ts';
import { findLimit, type Limit } from './panels/limits.ts';
import { SessionList } from './panels/sessions.ts';
import { startTips } from './ui/tips.ts';
import { drawModelNews, drawTip } from './chat/welcome.ts';
import { picture, Transcript, type Prompt, type Turn } from './chat/transcript.ts';

interface Model { value: string; resolvedModel: string; displayName: string; description: string; supportedEffortLevels?: string[]; supportsFastMode?: boolean; supportsAutoMode?: boolean }
interface SlashCommand { name: string; description: string; argumentHint?: string }
interface Preferences { model?: string; effort?: string; mode?: string; switchOnFlag?: boolean; suggestions?: boolean; saveAll?: boolean; readDebugger?: boolean; flash?: boolean; share?: boolean; focusView?: boolean; updateCheck?: boolean; browserDefault?: boolean; skippedUpdate?: string }

const modes: { value: string; label: string; detail: string; icon: IconName }[] = [
  { value: 'default', label: 'Manual', detail: 'Asks before edits and most commands', icon: 'hand' },
  { value: 'acceptEdits', label: 'Accept edits', detail: 'Edits and deletes project files without asking', icon: 'edit' },
  { value: 'plan', label: 'Plan', detail: 'Explores and presents a plan before editing', icon: 'plan' },
  { value: 'auto', label: 'Auto', detail: 'Runs what it judges lower-risk, blocks the rest, rarely asks', icon: 'auto' },
];
const effortNames: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };
const words = ['Thinking', 'Working', 'Pondering', 'Reading', 'Sketching', 'Connecting', 'Weighing', 'Untangling', 'Assembling', 'Polishing', 'Exploring', 'Piecing'];
const imageTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const maxImage = 5 * 1024 * 1024;

const state = {
  folder: null as string | null,
  ready: false,
  alive: false,
  busy: false,
  run: -1,
  sessionId: '',
  title: '',
  models: [] as Model[],
  commands: [] as SlashCommand[],
  model: 'default',
  effort: '',
  mode: 'default',
  fast: false,
  switchOnFlag: true,
  ultracode: false,
  ultracodeAvailable: false,
  flaggedEnd: '' as '' | 'edit' | 'stop',
  since: 0,
  active: null as Attachment | null,
  cacheEnds: 0,
  cacheMinutes: 0,
  restoring: '',
  reveal: '',
  stale: false,
  rewindTo: '',
  partial: false,
  word: '',
  retry: null as Retry | null,
  browser: false,
  context: null as CliEvent | null,
  version: '',
  solution: '',
  styles: [] as string[],
  style: 'default',
  stylesDir: '',
  planModel: '',
  stopping: false,
  askedStop: false,
  between: false,
  suggestion: '',
  thinking: false,
  thinkingTokens: 0,
  fork: false,
  away: false,
  titleAsked: 0,
};
let rewinding: { prompt: Prompt; conversation: boolean; edit: boolean; restoring?: boolean } | null = null;
const preferences: Preferences = readPreferences();
const attached: Attachment[] = [];
interface Queued extends Message { id: string; sent: boolean; recalled?: () => void }
const queue: Queued[] = [];
const asked: Extract<HostMessage, { kind: 'code' | 'errors' }>[] = [];
const askText = { explain: 'Explain this code:', fix: 'Find and fix the problem in this code:' };
let dismissedLimit = 0;
const requests = new Map<string, CliEvent>();

const scroller = byId('scroller');
const title = byId('title');
const changes = byId('changes');
const usageBar = byId('usage');
const usageEvery = 300_000;
const quietAfter = 30_000;
let usageAt = 0;
const notice = byId('notice');
const cards = byId('cards');
const queued = byId('queue');
const composer = byId('composer');
const chips = byId('chips');
const input = byId<HTMLTextAreaElement>('input');
const pill = byId<HTMLButtonElement>('model');
const modeButton = byId<HTMLButtonElement>('mode');
const clock = byId('clock');
const send = byId<HTMLButtonElement>('send');
const working = byId('working');
const menu = new Menu(byId('menu-place'));
const panel = new Menu(byId('panel-place'));
const transcript = new Transcript(() => ({ id: state.sessionId, title: state.title }), previewRewind, () => state.folder ?? '', (tool) => post({ kind: 'moveToBackground', id: tool }), reviewTurn);
byId('content').prepend(transcript.el);
const find = new FindBar(transcript.el, byId('scroller'), () => (transcript.hasOlder ? () => transcript.showOlder() : undefined), () => input.focus());
byId('panel-place').after(find.el);
const aside = new AsidePanel((number, question) => {
  if (!state.alive) start(state.sessionId || undefined);
  post({ kind: 'sideQuestion', number, question });
}, () => input.focus());
byId('queue').before(aside.el);

function readPreferences(): Preferences {
  try {
    return JSON.parse(localStorage.getItem('preferences') ?? '{}') ?? {};
  } catch {
    return {};
  }
}

function prefer(change: Preferences): void {
  Object.assign(preferences, change);
  localStorage.setItem('preferences', JSON.stringify(preferences));
}

function start(resume?: string, reopened = false): void {
  state.alive = true;
  state.run = -1;
  post({ kind: 'start', ...preferences, ...(state.browser ? { browser: true } : {}), ...(resume ? { resume, ...(reopened ? { reopened } : modes.some((m) => m.value === state.mode) ? { mode: state.mode } : {}) } : {}), ...(resume && state.fork ? { fork: true } : {}), ...(resume && state.rewindTo ? { rewindTo: state.rewindTo } : {}) });
}

function newSession(): void {
  resetConversation();
  state.title = '';
  if (state.stale) state.ready = false;
  if (state.ready) start();
  else post({ kind: 'ready' });
  state.stale = false;
  if (state.ready) post({ kind: 'listSessions' });
  render();
  input.focus();
  takeAsked();
}

function resetConversation(): void {
  aside.close(false);
  transcript.clear();
  rewinding = null;
  state.rewindTo = '';
  state.partial = false;
  state.flaggedEnd = '';
  state.planModel = '';
  state.fork = false;
  state.away = false;
  drawAway();
  state.browser = !!preferences.browserDefault;
  state.context = null;
  requests.clear();
  queue.length = 0;
  state.between = state.askedStop = false;
  state.suggestion = '';
  clearTasks();
  drawTasks();
  byId('context').hidden = true;
  state.sessionId = state.restoring = '';
  state.busy = false;
  state.cacheEnds = 0;
  changes.hidden = true;
  drawCards();
  drawQueue();
}

function openSession(session: Pick<Session, 'id' | 'title'>, reveal = ''): void {
  resetConversation();
  state.title = session.title;
  state.sessionId = state.restoring = session.id;
  state.reveal = reveal;
  post({ kind: 'history', id: session.id });
  start(session.id, true);
  render();
}

function restore(id: string): void {
  openSession({ id, title: '' });
  post({ kind: 'title', id });
  post({ kind: 'listSessions' });
}

function submit(): void {
  const text = input.value.trim();
  if (!text || !state.ready) return;
  if (text === '/clear') {
    input.value = '';
    leave(newSession);
    return;
  }
  const shown = commandPanels[/^\/([\w-]+)$/.exec(text)?.[1] ?? ''];
  if (shown) {
    input.value = '';
    shown();
    return;
  }
  const side = sideQuestion.exec(text);
  if (side) {
    if (state.away) return showNotice('Continue the session here first.');
    if (used(text, attached).length) return showNotice('A side question cannot use attached files. Remove them, or send a normal message.');
    setDraft({ text: '', files: [] });
    if (side[1]) aside.ask(side[1]);
    else aside.open();
    return;
  }
  if (!leftRewind()) return;
  const message = { text, files: used(text, attached) };
  setDraft({ text: '', files: [] });
  hand(message);
}

function takeAsked(): void {
  if (!state.ready || state.restoring) return;
  for (const message of asked.splice(0)) {
    const { action } = message;
    if (state.away) showNotice('Continue the session here first.');
    else if (action === 'add') {
      insert(`${askedText(message, attached)}${message.kind === 'errors' && message.items.length > 1 ? '\n' : ' '}`);
      render();
    } else if (leftRewind()) {
      const own: Attachment[] = [];
      const text = askedText(message, own);
      hand({ text: message.kind === 'code' ? `${askText[action]} ${text}` : message.items.length > 1 ? `Fix these errors:\n${text}` : `Fix this error: ${text}`, files: own });
    }
  }
}

function askedText(message: (typeof asked)[number], files: Attachment[]): string {
  const link = (file: Attachment): string => token(add(files, ranged(file)));
  if (message.kind === 'code') return message.files.map(link).join(' ');
  const lines = message.items.map(({ text, file, missing }) => `${inert(text)}${file ? ` ${link(file)}` : missing ? ` (${inert(missing)} is missing)` : ''}`);
  if (message.more) lines.push(`${message.more} more selected rows were left out.`);
  return lines.join('\n');
}

function hand(message: Message): void {
  if (state.busy) {
    queue.push({ id: crypto.randomUUID(), ...message, sent: false });
    sendQueued();
  } else deliver(message);
}

const commandPanels: Record<string, (() => void) | undefined> = {
  __proto__: null as never,
  usage: () => openPanel('account'),
  mcp: () => openPanel('mcp'),
  plugin: () => openPanel('plugins'),
  plugins: () => openPanel('plugins'),
  skills: () => openPanel('skills'),
  hooks: () => openPanel('hooks'),
  memory: () => openPanel('memory'),
  permissions: () => openPanel('permissions'),
  sandbox: () => openPanel('sandbox'),
  chrome: () => openPanel('chrome'),
  status: () => openPanel('status'),
  'output-style': () => openStyles(),
  context: openUsage,
  login: () => post({ kind: 'openTerminal', account: 'login' }),
  logout: () => openPanel('signout'),
  'remote-control': startRemote,
  rc: startRemote,
  fork: forkSession,
};

const forkBlock = (): string | undefined =>
  state.away ? 'Continue the session here first' : state.busy ? 'Stop the reply first' : backgroundTasks().length ? 'Wait until the running tasks finish' : !state.sessionId || transcript.empty ? 'No messages yet' : state.rewindTo || rewinding || state.fork ? 'Send a message first' : undefined;

function forkSession(): void {
  const block = forkBlock();
  if (block) return showNotice(`${block}.`);
  state.fork = true;
  state.cacheEnds = 0;
  state.suggestion = '';
  start(state.sessionId);
  transcript.aside('Your next message continues in a copy. The original session stays as it was.');
  render();
  scrollDown();
}

const remoteBlock = (): string | undefined =>
  state.away ? 'This session is already open in a terminal' : state.busy ? 'Stop the reply first' : backgroundTasks().length ? 'Wait until the running tasks finish' : !state.sessionId || transcript.empty ? 'No messages yet' : state.rewindTo || rewinding ? 'Send a message first' : undefined;

function startRemote(): void {
  const block = remoteBlock();
  if (block) return showNotice(`${block}.`);
  openRemote(() => {
    const changed = remoteBlock();
    if (changed) return showNotice(`${changed}.`);
    const { model, effort } = preferences;
    post({ kind: 'remoteControl', id: state.sessionId, model, effort, mode: state.mode, ...(state.browser ? { browser: true } : {}) });
  });
}

function onHandedOff(): void {
  state.alive = false;
  state.run = -1;
  state.away = true;
  settle();
  drawAway();
  render();
  byId('away').querySelector('button')?.focus();
}

function drawAway(): void {
  const bar = byId('away');
  bar.hidden = !state.away;
  if (!state.away) return;
  bar.replaceChildren(
    h('span', { class: 'update-text' }, 'This session is open in a terminal with Remote Control. Close it there, then continue here.'),
    h('button', { class: 'secondary', click: () => openSession({ id: state.sessionId, title: state.title }) }, 'Continue here'),
  );
}

function leftRewind(): boolean {
  if (rewinding?.restoring) showNotice('Wait until the files are restored.');
  else if (rewinding) closeRewind();
  return !rewinding;
}

const needsBrowser = (text: string): boolean => !state.browser && /(?:^|\s)@browser(?=\s|$)/.test(text);

const outgoing = (message: Message): ReturnType<typeof toCli> & { share?: boolean } => ({ ...toCli(message, state.folder ?? ''), ...(preferences.share !== false && shares(state.active, message) ? { share: true } : {}) });

function sendQueued(): void {
  for (const item of queue) {
    if (item.sent) continue;
    if (needsBrowser(item.text)) break;
    item.sent = true;
    post({ kind: 'send', id: item.id, ...outgoing(item) });
  }
  drawQueue();
}

function runQueue(): void {
  state.between = queue.some((m) => m.sent);
  if (state.between) {
    state.busy = true;
    state.since = Date.now();
    return;
  }
  state.stopping = state.askedStop = false;
  while (!state.busy && queue.length) {
    const { text, files } = queue.shift()!;
    deliver({ text, files });
  }
  sendQueued();
}

function onRead(id: string): void {
  const index = queue.findIndex((m) => m.id === id);
  if (index < 0) return;
  const follow = nearBottom();
  state.between = false;
  const [item] = queue.splice(index, 1);
  transcript.addUser(item!.text, item!.files, id);
  drawQueue();
  render();
  if (follow) scrollDown();
}

function onTurnStarted(): void {
  state.between = false;
  const next = queue[0];
  if (next?.sent && next.text.startsWith('/')) onRead(next.id);
}

function giveBack(which: (item: Queued) => boolean): void {
  const items = queue.filter(which);
  if (!items.length) return;
  queue.splice(0, queue.length, ...queue.filter((m) => !items.includes(m)));
  setDraft(join(...items, draft()));
  drawQueue();
}

function recall(item: Queued, then: () => void): void {
  if (item.recalled) return;
  if (item.sent) {
    item.recalled = then;
    post({ kind: 'cancelQueued', id: item.id });
  } else {
    queue.splice(queue.indexOf(item), 1);
    then();
  }
  drawQueue();
}

function onRecalled(data: CliEvent): void {
  const item = queue.find((m) => m.id === data.message_uuid);
  const then = item?.recalled;
  if (!item || !then) return;
  delete item.recalled;
  if (data.cancelled) {
    queue.splice(queue.indexOf(item), 1);
    then();
    if (state.between && !queue.some((m) => m.sent)) rest();
  }
  drawQueue();
}

function onNotSent(id: string, reason: string): void {
  const prompt = transcript.rewindable.find((p) => p.id === id);
  if (prompt) {
    transcript.cut(prompt);
    setDraft(join(prompt, draft()));
    if (transcript.empty) state.title = '';
    settle();
  } else {
    giveBack((m) => m.id === id);
    if (state.between && !queue.some((m) => m.sent)) rest();
  }
  render();
  showNotice(reason);
}

function sendNow(item: Queued): void {
  recall(item, () => {
    const next = { id: crypto.randomUUID(), text: item.text, files: item.files, sent: true };
    queue.unshift(next);
    post({ kind: 'send', id: next.id, ...outgoing(next), now: true });
  });
}

function rest(): void {
  settle();
  runQueue();
}

function onInterrupted(data: CliEvent): void {
  state.askedStop = false;
  giveBack((m) => !m.sent || !Array.isArray(data.cancelled) || data.cancelled.includes(m.id));
  if (state.between && !queue.length) rest();
}

const draft = (): Message => ({ text: input.value, files: used(input.value, attached) });

function setDraft({ text, files }: Message): void {
  input.value = text;
  attached.splice(0, attached.length, ...files);
  render();
}

function deliver(message: Message): void {
  const browse = needsBrowser(message.text);
  if (browse && backgroundTasks().length) {
    setDraft(join(message, draft()));
    showNotice('Claude in Chrome needs a restart of the CLI. Send this again when the running tasks finish.');
    return;
  }
  state.browser ||= browse;
  if (!state.alive || browse) start(state.sessionId || undefined);
  const id = crypto.randomUUID();
  transcript.addUser(message.text, message.files, id);
  if (!state.title) state.title = message.text.split('\n')[0]!.slice(0, 80) || 'Image';
  post({ kind: 'send', id, ...outgoing(message) });
  state.busy = true;
  state.suggestion = transcript.lastFailure = '';
  state.stopping = state.askedStop = state.between = false;
  state.since = Date.now();
  render();
  scrollDown();
}

function previewRewind(prompt: Prompt, edit = false): void {
  if (state.away) return showNotice('Continue the session here before you rewind.');
  if (state.busy || !state.sessionId) {
    showNotice('Stop the reply before you rewind.');
    return;
  }
  if (rewinding && (rewinding.restoring || !cards.firstChild)) return;
  if (!state.alive) start(state.sessionId);
  rewinding = { prompt, conversation: false, edit };
  post({ kind: 'rewindPreview', id: prompt.id });
}

function closeRewind(): void {
  rewinding = null;
  drawCards();
}

function showRewind(data: CliEvent, error = ''): void {
  const current = rewinding;
  if (!current || state.busy || requests.size) return;
  const files: string[] = data.filesChanged ?? [];
  const code = !!data.canRewind && files.length > 0;
  const restore = (conversation: boolean): void => {
    current.conversation = conversation;
    current.restoring = true;
    drawCards();
    post({ kind: 'rewindFiles', id: current.prompt.id });
  };
  const talk = (): void => {
    closeRewind();
    rewindConversation(current.prompt);
  };
  if (current.edit && data.canRewind && !code) return talk();
  const choices: Choice[] = [
    ...(code ? [{ label: 'Rewind code and conversation', run: () => restore(true) }] : []),
    { label: code ? 'Rewind conversation only' : 'Rewind conversation', run: talk },
    ...(code ? [{ label: 'Rewind code only', run: () => restore(false) }] : []),
    { label: 'Fork session from here', run: () => (closeRewind(), rewindConversation(current.prompt, true)) },
    { label: 'Cancel', run: closeRewind },
  ];
  const reason = error || data.error || (data.canRewind ? 'No file changes to undo.' : 'File changes cannot be undone for this message.');
  const details = code
    ? [h('div', {}, `These files go back to how they were before this message, including edits you made since (+${data.insertions ?? 0} −${data.deletions ?? 0}):`), h('div', { class: 'path' }, ...files.map((f) => h('div', {}, f))), h('div', { class: 'muted' }, 'Changes made by shell commands or subagents are not undone.')]
    : [h('div', { class: 'muted' }, String(reason))];
  const card = choiceCard('Rewind to before this message?', [h('div', { class: 'rewind-prompt' }, current.prompt.text || 'Image'), ...details], choices);
  menu.close();
  cards.dataset.id = 'rewind';
  cards.replaceChildren(card);
  card.focus();
}

function rewindConversation(prompt: Prompt, fork = false): void {
  const next = join(prompt, draft());
  if (prompt.first && !state.partial) newSession();
  else {
    transcript.cut(prompt);
    state.rewindTo = prompt.id;
    state.cacheEnds = 0;
    state.fork = fork;
    start(state.sessionId);
  }
  setDraft(next);
  input.focus();
}

function onRewound(data: CliEvent): void {
  const current = rewinding;
  closeRewind();
  if (!current) return;
  if (!data.canRewind) {
    showNotice(String(data.error ?? 'The files could not be restored.'));
    return;
  }
  if (current.conversation) rewindConversation(current.prompt);
  showNotice(data.skippedLinks ? `Files restored, except ${data.skippedLinks} linked files.` : 'Files restored.');
}

function openRewind(): void {
  const items = transcript.rewindable.toReversed().map((p): Item => ({ label: p.text.split('\n')[0] || 'Image', run: () => previewRewind(p) }));
  panel.open({ kind: 'sessions', label: 'Rewind', groups: [{ items }], tab: 'Rewind to before', filter: 'Search messages…', empty: 'No messages to rewind to' }, byId('commands'));
}

function settle(): void {
  state.busy = false;
  endForeground();
  drawTasks();
  transcript.finish();
  requests.clear();
  drawCards();
}

function onCli(event: CliEvent): void {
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
  else if (event.type === 'assistant' && !event.parent_tool_use_id) unseen = true;
  drawJump();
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

function onAnswered(id: string, problem?: string | null): void {
  if (!requests.has(id)) return;
  if (!problem) {
    requests.delete(id);
    drawCards();
    render();
    return;
  }
  const card = cards.querySelector<HTMLElement>('.card');
  if (cards.dataset.id !== id || !card) return;
  card.inert = false;
  card.focus();
  showNotice(problem);
}

function answerFlagged(id: string, request: CliEvent, choice?: 'retry_fallback' | 'edit_prompt'): void {
  if (choice !== 'retry_fallback') for (const item of [...queue]) recall(item, () => setDraft(join(draft(), item)));
  post({ kind: 'answer', id, allow: false, choice });
  requests.delete(id);
  if (choice === 'retry_fallback') transcript.retract(request.payload?.retractedMessageUuids);
  state.flaggedEnd = choice === 'retry_fallback' ? '' : choice === 'edit_prompt' ? 'edit' : 'stop';
  drawCards();
  render();
}

const nameOf = (id: unknown): string => state.models.find((m) => m.value !== 'default' && (m.resolvedModel === id || m.value === id))?.displayName ?? (typeof id === 'string' ? id : 'another model');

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

function callUser(): void {
  if (preferences.flash !== false) post({ kind: 'attention' });
}

function onReply(response: CliEvent): void {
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
    usageAt = Date.now();
    info.usage = { ...data, behaviors: data.behaviors ?? info.usage?.behaviors };
    drawUsage();
    redrawPanels();
    const added = data.session?.total_lines_added ?? 0;
    const removed = data.session?.total_lines_removed ?? 0;
    drawChanges(added, removed);
  }
  render();
}

function drawChanges(added = 0, removed = 0): void {
  changes.hidden = !transcript.edited;
  changes.replaceChildren(added || removed ? counts(added, removed) : '±');
}

const counts = (added: number, removed: number): HTMLElement => h('span', {}, added > 0 && h('span', { class: 'added' }, `+${short(added)}`), added > 0 && removed > 0 && ' ', removed > 0 && h('span', { class: 'removed' }, `−${short(removed)}`));
const short = (count: number): string => (count < 1000 ? String(count) : `${(count / 1000).toFixed(count < 10_000 ? 1 : 0).replace(/\.0$/, '')}k`);

function onTask(event: CliEvent): void {
  const task = trackTask(event);
  if (event.subtype === 'task_progress' && event.description) transcript.busyWith(event.tool_use_id, event.description);
  if (event.subtype === 'task_notification') {
    if (task?.background && !task.ambient) transcript.taskEnded(task.title, task.status, task.type === 'local_agent', event.summary ?? '');
    transcript.busyWith(event.tool_use_id, '');
  }
  drawTasks();
}

function drawTasks(): void {
  const chip = byId('tasks');
  const count = activeTasks().length;
  const away = backgroundTasks().length === count;
  chip.hidden = !count;
  chip.dataset.tip = `${count === 1 ? `A ${away ? 'background ' : ''}task is` : `${count} ${away ? 'background ' : ''}tasks are`} running · Click to open the agent map`;
  chip.replaceChildren(h('span', { class: 'task-dot live' }, icon('task', 14)), count === 1 ? '1 task' : `${count} tasks`);
}

function drawContext(data: CliEvent): void {
  state.context = data;
  const ring = byId('context');
  const buffer = (data.categories as CliEvent[] | undefined)?.find((c) => c.kind === 'buffer')?.tokens ?? 0;
  const room = (data.rawMaxTokens ?? 0) - buffer;
  const used = Math.round(Math.min(100, Math.max(0, room > 0 ? (data.totalTokens / room) * 100 : data.percentage)));
  ring.hidden = false;
  ring.style.setProperty('--used', `${used}%`);
  ring.dataset.tip = `${100 - used}% of context remaining${buffer ? ' until auto-compact' : ''}.`;
  ring.dataset.hint = 'Click to see usage or compact.';
  ring.ariaLabel = `${used}% of context used, see usage or compact`;
  usage.data = data;
  redrawUsage();
}

function drawLimit(limit: Limit | null): void {
  const box = byId('limit');
  box.hidden = !limit || limit.resets === dismissedLimit;
  if (!limit) return;
  const usage = (label: string, style: string): HTMLElement => h('button', { class: style, click: () => post({ kind: 'openLink', url: 'https://claude.ai/settings/usage' }) }, label);
  const close = h('button', { class: 'ghost', label: 'Dismiss', click: () => ((dismissedLimit = limit.resets), (box.hidden = true)) }, icon('close', 14));
  box.replaceChildren(
    icon('warning'),
    h('div', { class: 'limit-text' }, h('div', {}, h('strong', {}, limit.text), ` · resets ${limit.resetsText}${limit.credits ? ' · continue with usage credits' : ''}`)),
    h('div', { class: 'limit-side' }, close, usage(limit.credits ? 'View usage' : 'Get more usage', 'limit-more')),
  );
}

function trackCache(usage: CliEvent | undefined, at = Date.now()): void {
  if (!usage) return;
  if (usage.cache_creation?.ephemeral_1h_input_tokens) state.cacheMinutes = 60;
  else if (usage.cache_creation?.ephemeral_5m_input_tokens) state.cacheMinutes = 5;
  if (state.cacheMinutes) state.cacheEnds = at + state.cacheMinutes * 60_000;
}

function onHost(message: HostMessage): void {
  switch (message.kind) {
    case 'state':
      onState(message);
      break;
    case 'focus':
      if (!dialogName()) (cards.querySelector<HTMLElement>('.card') ?? input).focus();
      break;
    case 'edited':
      if (cards.dataset.id === message.id) drawEdited(cards, message.state);
      break;
    case 'answered':
      onAnswered(message.id, message.problem);
      break;
    case 'active':
      state.active = message.file;
      drawActive();
      break;
    case 'folderChanged':
      state.solution = message.solution ?? '';
      onFolderChanged(message.folder);
      break;
    case 'started':
      state.run = message.run;
      onStarted();
      break;
    case 'cli':
      if (message.run === state.run) onCli(message.event);
      break;
    case 'exit':
      if (message.run === state.run) onExit(message.code, message.error);
      break;
    case 'history':
      if (message.id === state.restoring) onHistory(message.records, !!message.partial);
      break;
    case 'sessions':
      onSessions(message.items, message.archived);
      break;
    case 'sessionDone':
      if (message.action === 'delete' && state.folder) drafts.forget(state.folder, message.done);
      sessions.done(message);
      break;
    case 'changes':
      if (message.id === state.sessionId) onChanges(message.items);
      break;
    case 'turnChanges':
      if (message.id === state.sessionId && message.prompt === reviewed?.prompt) onTurnChanges(message.items);
      break;
    case 'undone':
      if (message.id !== state.sessionId) break;
      if (message.problem) showNotice(message.problem);
      if (reviewed?.shown && reviewed.prompt === message.prompt) askTurnChanges();
      break;
    case 'title':
      if (message.id === state.sessionId) state.title = message.title;
      render();
      break;
    case 'handedOff':
      if (message.id === state.sessionId) onHandedOff();
      break;
    case 'files':
      onFiles(message.query, message.items);
      break;
    case 'mcpProblems':
      onMcpProblems(message.items);
      break;
    case 'plugins':
      onPlugins(message.items, message.markets);
      break;
    case 'pluginResults':
      onPluginResults(message.query, message.total, message.items);
      break;
    case 'pluginOptions':
      openOptionsForm(message.name, message.options);
      break;
    case 'saved':
      if (!onSaved(message) && message.error) showNotice(message.error);
      break;
    case 'filesRead':
      for (const file of message.files) Object.assign(attached.find((other) => other.path === file.path && !other.from) ?? {}, { mediaType: file.mediaType, data: file.data });
      render();
      break;
    case 'attached':
      attach(message.files);
      break;
    case 'notSent':
      onNotSent(message.id, message.text);
      break;
    case 'code':
    case 'errors':
      asked.push(message);
      takeAsked();
      break;
    case 'theme':
      for (const name of ['background', 'text', 'link', 'highlight', 'button'] as const) document.documentElement.style.setProperty(`--${name}`, message[name]);
      document.documentElement.dataset.theme = message.dark ? 'dark' : 'light';
      break;
    case 'update':
      onUpdate(message.current, message.newer);
      break;
    case 'error':
      if (!onHostError(message.text)) showNotice(message.text);
  }
}

function onState(message: Extract<HostMessage, { kind: 'state' }>): void {
  const moved = state.folder !== null && state.folder !== message.folder;
  state.folder = message.folder;
  state.solution = message.solution ?? '';
  const ready = message.installed && message.trusted && !!message.folder;
  if (moved || !ready) {
    closeDialog(false);
    sessions.reset();
    drawRecent();
    drawTip(false);
  }
  if (!ready) {
    state.ready = false;
    resetConversation();
    setup(message);
    return;
  }
  notice.hidden = true;
  if (!state.ready || moved) {
    state.ready = true;
    if (message.resume) restore(message.resume);
    else newSession();
    void welcomeBack(message.folder!);
    checkUpdate();
  }
}

const drafts = new DraftKeeper();
let welcomed = '';
let lastOpen = '';

async function welcomeBack(folder: string): Promise<void> {
  if (welcomed === folder) return;
  welcomed = folder;
  lastOpen = '';
  const last = lastSession(folder);
  if (!(await onlyChat(folder)) || state.folder !== folder) return;
  lastOpen = last;
  drawRecent();
  const kept = readKept(folder);
  if (!kept || input.value) return;
  setDraft({ text: kept.text, files: kept.files });
  if (kept.reread.length) post({ kind: 'readFiles', paths: kept.reread });
  if (kept.lost) showNotice('Your unsent text is back. Pasted pictures were not kept.');
}

function drawContinue(): void {
  const session = lastOpen && !state.sessionId ? sessions.find(lastOpen) : undefined;
  const button = byId('continue');
  button.hidden = !session;
  if (!session) return;
  button.replaceChildren('Continue ', h('strong', {}, session.title));
  button.title = session.title;
  button.onclick = () => openSession(session);
}

function onFolderChanged(folder: string | null): void {
  if (folder === state.folder && state.ready) return;
  if (transcript.empty) {
    closeDialog(false);
    state.ready = false;
    post({ kind: 'ready' });
  } else {
    state.stale = true;
    showNotice(`This chat stays in ${state.folder}. New sessions use ${folder ?? 'the folder you choose'}.`);
  }
}

function onExit(code: number, error: string): void {
  rewinding = null;
  const wasBusy = state.busy;
  aside.stop('The chat ended before the answer came.');
  clearTasks();
  drawTasks();
  transcript.idle();
  state.alive = false;
  state.flaggedEnd = '';
  state.stopping = state.askedStop = state.between = false;
  giveBack(() => true);
  settle();
  if (wasBusy) callUser();
  if (wasBusy || error) transcript.note(error || `The claude process ended (code ${code}). Your next message continues this session.`, true);
  render();
}

function onHistory(records: CliEvent[], partial: boolean): void {
  state.restoring = '';
  transcript.load(records);
  drawChanges();
  state.partial = partial;
  if (partial) showNotice('This is a long session. Only the latest part is shown.');
  const last = records.findLast((r) => r.type === 'assistant');
  if (last?.timestamp) trackCache(last.message?.usage, Date.parse(last.timestamp));
  render();
  if (!state.reveal || !transcript.reveal(state.reveal)) scrollDown();
  state.reveal = '';
  takeAsked();
}

const sessions = new SessionList({
  panel,
  opener: byId('history'),
  post,
  notice: showNotice,
  current: () => state.sessionId,
  isCurrent: (id) => !state.fork && id === state.sessionId,
  open: (session) => leave(() => openSession(session)),
  changed: drawRecent,
});
function onSessions(items: Session[], archived = false): void {
  sessions.receive(items, archived);
  const current = sessions.find(state.sessionId);
  if (current) state.title = current.title;
  drawRecent();
  render();
}

function drawRecent(): void {
  sessions.drawRecent(byId('recent'));
  drawTip(!sessions.recent.length);
  drawContinue();
}

function askTitle(): void {
  if (!state.sessionId || transcript.rewindable.length !== 1 || Date.now() - state.titleAsked < 3000) return;
  state.titleAsked = Date.now();
  post({ kind: 'title', id: state.sessionId });
}

function setup(message: Extract<HostMessage, { kind: 'state' }>): void {
  const choose = h('button', { class: message.trusted ? 'primary' : 'secondary', click: () => post({ kind: 'chooseFolder' }) }, 'Choose folder');
  if (!message.installed)
    showNotice(h('div', { class: 'setup' }, h('h2', {}, 'Claude CLI not found'), h('p', {}, 'Install the claude command line tool, sign in once in a terminal, then try again.'), h('button', { class: 'primary', click: () => post({ kind: 'ready' }) }, 'Try again')));
  else if (!message.folder) showNotice(h('div', { class: 'setup' }, h('h2', {}, 'No folder open'), h('p', {}, 'Open a solution or a folder, or choose one for this chat.'), choose));
  else
    showNotice(
      h(
        'div',
        { class: 'setup' },
        h('h2', {}, 'Do you trust this folder?'),
        h('p', { class: 'path' }, message.folder),
        h('p', {}, 'Files in this folder can change how the assistant behaves, and it can read, edit and run code here. Continue only if you trust its contents.'),
        h('div', { class: 'card-buttons' }, choose, h('button', { class: 'primary', click: () => post({ kind: 'trust' }) }, 'Trust this folder')),
      ),
    );
  render();
}

function showNotice(content: string | Node): void {
  const close = typeof content === 'string' && h('button', { class: 'ghost', label: 'Dismiss', click: () => void (notice.hidden = true) }, icon('close', 14));
  notice.className = typeof content === 'string' ? 'toast' : '';
  notice.replaceChildren(content, ...(close ? [close] : []));
  notice.hidden = false;
  if (!close) notice.scrollIntoView({ block: 'nearest' });
}

const updateBar = byId('update');
let updating = '';
const checkUpdate = (): void => void (state.ready && preferences.updateCheck !== false && post({ kind: 'checkUpdate' }));

function onUpdate(current: string, newer: string | null): void {
  if (preferences.updateCheck === false) return;
  if (newer && newer !== updating && newer !== preferences.skippedUpdate) {
    updating = '';
    drawUpdate(`Claude Code ${newer} is available. You have ${current}.`, 'Update', () => runUpdate(newer), newer);
  } else if (!newer && updating) {
    updating = '';
    drawUpdate(`Claude Code is now ${current}. New sessions use it.`, 'New session', () => {
      updateBar.hidden = true;
      leave(newSession);
    });
  } else if (!newer) updateBar.hidden = true;
}

function runUpdate(version: string): void {
  updating = version;
  post({ kind: 'openTerminal', update: true });
  drawUpdate(`Finish the update to ${version} in the terminal.`, 'Try again', () => runUpdate(version), version);
}

function drawUpdate(text: string, action: string, run: () => void, skip = ''): void {
  const dismiss = (): void => {
    if (skip) prefer({ skippedUpdate: skip });
    updateBar.hidden = true;
  };
  updateBar.replaceChildren(h('span', { class: 'update-text' }, text), h('button', { class: 'secondary', click: run }, action), h('button', { class: 'ghost', label: 'Dismiss', click: dismiss }, icon('close', 14)));
  updateBar.hidden = false;
}

const model = (): Model | undefined => state.models.find((m) => m.value === state.model);

function modelName(): string {
  const planning = state.mode === 'plan' && state.models.find((m) => m.value !== 'default' && m.resolvedModel === state.planModel);
  if (planning) return planning.displayName;
  const current = model();
  if (!current) return state.model === 'default' ? 'Default' : state.model;
  return (state.models.find((m) => m.value !== 'default' && m.resolvedModel === current.resolvedModel) ?? current).displayName;
}

function setModel(value: string): void {
  state.model = value;
  state.planModel = '';
  prefer({ model: value === 'default' ? undefined : value });
  if (state.alive) post({ kind: 'setModel', value });
  render();
}

function setEffort(value: string): void {
  if (value === state.effort) return;
  state.effort = value;
  prefer({ effort: value });
  if (state.alive) post({ kind: 'setEffort', value });
  render();
}

function setMode(value: string): void {
  state.mode = value;
  prefer({ mode: value });
  if (state.alive) post({ kind: 'setMode', value });
  render();
}

let shownRatio = '';
function slider(levels: string[]): HTMLElement {
  const current = Math.max(0, levels.indexOf(state.effort));
  const at = (i: number): string => String(levels.length < 2 ? 0 : i / (levels.length - 1));
  const fill = h('span', { class: 'slider-fill' });
  const knob = h('span', { class: 'slider-knob' });
  fill.style.setProperty('--ratio', at(current));
  knob.style.setProperty('--ratio', at(current));
  if (shownRatio && shownRatio !== at(current) && !calm()) {
    const timing = { duration: 180, easing: 'cubic-bezier(.165, .84, .44, 1)' };
    const place = (ratio: string, inset: number): string => `calc(${inset}px + (100% - 18px) * ${ratio})`;
    fill.animate([{ width: place(shownRatio, 18) }, { width: place(at(current), 18) }], timing);
    knob.animate([{ left: place(shownRatio, 2) }, { left: place(at(current), 2) }], timing);
  }
  shownRatio = at(current);
  const stops = levels.map((level, i) => {
    const stop = h('span', { class: i <= current ? 'slider-stop on' : 'slider-stop', click: (event) => (event.stopPropagation(), pickEffort(level)) });
    stop.style.setProperty('--ratio', at(i));
    return stop;
  });
  const el = h('span', { class: 'slider', role: 'slider', label: 'Effort' }, fill, ...stops, knob);
  el.setAttribute('aria-valuetext', effortNames[state.effort] ?? state.effort);
  return el;
}

function pickEffort(level: string): void {
  setEffort(level);
  if (menu.kind === 'model') menu.update(modelGroups());
  if (menu.kind === 'commands') updateCommands();
}

function effortItem(): Item[] {
  const levels = model()?.supportedEffortLevels ?? [];
  if (!levels.length) return [];
  const move = (step: number): void => pickEffort(levels[Math.max(0, Math.min(levels.length - 1, levels.indexOf(state.effort) + step))]!);
  return [
    {
      label: 'Effort',
      detail: `(${effortNames[state.effort] ?? 'Default'})`,
      right: slider(levels),
      keepOpen: true,
      run: () => pickEffort(levels[(levels.indexOf(state.effort) + 1) % levels.length]!),
      key: (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return false;
        move(event.key === 'ArrowRight' ? 1 : -1);
        return true;
      },
    },
  ];
}

const ultracodeItem = (detail?: string): Item[] =>
  state.ultracodeAvailable ? [{ label: 'Ultracode', detail, tip: 'Run dynamic workflows on every task (this session only)', right: knob(state.ultracode), keepOpen: true, run: toggleUltracode }] : [];

let allModels = false;
function modelGroups(): Group[] {
  const items = state.models.map((m): Item => ({ label: m.displayName, detail: m.description, checked: m.value === state.model, run: () => setModel(m.value) }));
  const more: Item[] = items.length > 5 ? [{ label: 'More models', quiet: true, right: icon(allModels ? 'up' : 'down', 12), keepOpen: true, run: () => ((allModels = !allModels), menu.update(modelGroups())) }] : [];
  return [{ title: 'Model', items: [...items.slice(0, 5), ...more, ...(allModels ? items.slice(5) : [])] }, { items: [...effortItem(), ...ultracodeItem()] }];
}

function openModels(): void {
  if (menu.kind === 'model') return menu.close();
  allModels = model() ? state.models.indexOf(model()!) >= 5 : false;
  menu.open({ kind: 'model', label: 'Model', groups: modelGroups(), empty: 'Loading models…', closed: () => input.focus() }, pill);
}

function openModes(): void {
  if (menu.kind === 'modes') return menu.close();
  const items = modes.map((m): Item => ({ label: m.label, detail: m.detail, icon: m.icon, checked: m.value === state.mode, run: () => setMode(m.value) }));
  menu.open({ kind: 'modes', label: 'Mode', groups: [{ title: 'Mode', hint: () => h('span', {}, h('kbd', {}, 'Shift'), ' ', h('kbd', {}, 'Tab'), ' to switch'), items }], closed: () => input.focus() }, modeButton);
}

const contextItems = (): Item[] => [
  { label: 'Attach file', detail: 'From your computer', icon: 'upload', run: () => post({ kind: 'attach' }) },
  { label: 'Mention file', detail: 'From this project', icon: 'file', run: () => (insert('@'), typed()) },
  { label: 'Browse the web', detail: 'With Claude in Chrome', icon: 'globe', run: () => insert('@browser ') },
];


function commandGroups(): Group[] {
  const groups: Group[] = [
    { title: 'Context', items: contextItems().map((item) => ({ ...item, icon: undefined, detail: undefined, label: item.label === 'Mention file' ? 'Mention file from this project' : item.label })) },
    {
      title: 'Session',
      items: [
        { label: 'Rewind', detail: 'Code and conversation', off: state.busy ? 'Stop the reply first' : transcript.rewindable.length ? undefined : 'No messages yet', run: openRewind },
        { label: 'Fork session', detail: '/fork', off: forkBlock(), run: forkSession },
        { label: 'Remote Control', detail: '/remote-control, /rc', off: remoteBlock(), run: startRemote },
        { label: 'Bookmarks', detail: 'Saved responses', run: openBookmarks },
        { label: 'Find in chat', detail: 'Ctrl+F', run: () => find.open() },
        { label: 'Export session', detail: 'Copy as text', run: exportSession },
        { label: 'Clear session', detail: 'Start a new session', run: () => leave(newSession) },
      ],
    },
    {
      title: 'Model',
      items: [
        { label: 'Switch model', right: model()?.displayName ?? modelName(), run: openModels },
        ...effortItem(),
        ...ultracodeItem('Run workflows'),
        { label: 'Toggle fast mode', right: state.fast ? 'On' : '', off: model()?.supportsFastMode ? undefined : 'This model has no fast mode', run: toggleFast },
        { label: 'Switch models when a message is flagged', tip: 'Continue with another model instead of stopping', right: knob(state.switchOnFlag), keepOpen: true, run: toggleSwitchOnFlag },
      ],
    },
    {
      title: 'Customize',
      items: [
        { label: 'MCP servers', detail: 'Connected tools', run: () => openPanel('mcp') },
        { label: 'Plugins', run: () => openPanel('plugins') },
        { label: 'Slash commands', run: () => openPanel('skills') },
        { label: 'Hooks', run: () => openPanel('hooks') },
        { label: 'Instructions', detail: 'CLAUDE.md files', run: () => openPanel('instructions') },
        { label: 'Memory', detail: 'What Claude remembers', run: () => openPanel('memory') },
        { label: 'Output styles', detail: 'Response format', run: openStyles },
        { label: 'Permissions', run: () => openPanel('permissions') },
        { label: 'Sandbox', detail: 'Limits for commands', run: () => openPanel('sandbox') },
        { label: 'Open Claude in Terminal', right: icon('terminal', 14), run: () => post({ kind: 'openTerminal' }) },
      ],
    },
    {
      title: 'Settings',
      items: [
        { label: 'Claude settings', detail: 'settings.json', run: () => post({ kind: 'openClaudeFile', which: 'settings' }) },
        { label: 'Focus view', detail: 'Hide tool calls', tip: 'Show only messages and results', right: knob(!!preferences.focusView), keepOpen: true, run: toggleFocusView },
        { label: 'Suggest the next message', detail: 'Tab accepts it', tip: 'Show a likely next message in the empty box', right: knob(preferences.suggestions !== false), keepOpen: true, run: toggleSuggestions },
        { label: 'Save all files before commands', tip: 'Otherwise shell commands may see the old text of unsaved files', right: knob(!!preferences.saveAll), keepOpen: true, run: toggleSaveAll },
        { label: 'Let Claude read the debugger', tip: 'Claude can see where the program stopped. Variables are read only after you say yes, each time', right: knob(!!preferences.readDebugger), keepOpen: true, run: toggleReadDebugger },
        { label: 'Flash when Claude needs you', tip: 'The taskbar button flashes when a reply is done or a question waits, and Visual Studio is not in front', right: knob(preferences.flash !== false), keepOpen: true, run: toggleFlash },
        { label: 'Check for Claude updates', right: knob(preferences.updateCheck !== false), keepOpen: true, run: toggleUpdateCheck },
        { label: 'Claude in Chrome', run: () => openPanel('chrome') },
      ],
    },
    {
      title: 'Account',
      items: [
        { label: 'Account and usage', run: () => openPanel('account') },
        { label: 'Switch account', run: () => post({ kind: 'openTerminal', account: 'login' }) },
        { label: 'Sign out', run: () => openPanel('signout') },
      ],
    },
    {
      title: 'Support',
      hint: () => h('span', { class: 'menu-version' }, state.version ? `v${state.version}` : ''),
      items: [
        { label: 'Status', detail: 'Version, model, servers', run: () => openPanel('status') },
        { label: 'View help docs', run: () => post({ kind: 'openLink', url: 'https://code.claude.com/docs' }) },
      ],
    },
  ];
  for (const item of groups.flatMap((group) => group.items)) {
    const { run } = item;
    if (!item.keepOpen)
      item.run = () => {
        if (/^\/\S*$/.test(input.value)) input.value = '';
        run?.();
        render();
      };
  }
  return [
    ...groups,
    { title: 'Slash commands', items: [...(state.commands.some((c) => c.name === 'btw') ? [] : [btw]), ...state.commands].map((c): Item => ({ label: `/${c.name}`, detail: c.description, run: () => runCommand(c) })) },
  ];
}

const btw: SlashCommand = { name: 'btw', description: 'Ask a quick side question without interrupting Claude', argumentHint: '<question>' };
const updateCommands = (): void => menu.update(commandGroups(), /^\/(\S*)$/.exec(input.value)?.[1]);

function openCommands(): void {
  if (menu.kind === 'commands') return menu.close();
  menu.open({ kind: 'commands', label: 'Commands', groups: commandGroups(), filter: 'Filter commands…', closed: () => input.focus() }, byId('commands'));
}

function runCommand(command: SlashCommand): void {
  input.value = `/${command.name}${command.argumentHint ? ' ' : ''}`;
  input.focus();
  if (!command.argumentHint) submit();
}

function toggleFast(): void {
  state.fast = !state.fast;
  post({ kind: 'setFastMode', on: state.fast });
  render();
}

let flipped = false;
const knob = (on: boolean): HTMLElement => h('span', { class: `switch${on ? ' on' : ''}${flipped ? ' flipped' : ''}`, role: 'img', label: on ? 'On' : 'Off' });

function flip(change: () => void): void {
  change();
  flipped = true;
  if (menu.kind === 'model') menu.update(modelGroups());
  else updateCommands();
  flipped = false;
  const moved = document.querySelector('.switch.flipped');
  moved?.addEventListener('animationend', () => moved.classList.remove('flipped'), { once: true });
}

function toggleSuggestions(): void {
  flip(() => {
    prefer({ suggestions: preferences.suggestions === false });
    state.suggestion = '';
    render();
  });
}

function toggleSaveAll(): void {
  flip(() => {
    prefer({ saveAll: !preferences.saveAll });
    post({ kind: 'setSaveAll', on: !!preferences.saveAll });
  });
}

function toggleReadDebugger(): void {
  flip(() => {
    prefer({ readDebugger: !preferences.readDebugger });
    post({ kind: 'setReadDebugger', on: !!preferences.readDebugger });
  });
}

function toggleFlash(): void {
  flip(() => prefer({ flash: preferences.flash === false }));
}

function toggleUpdateCheck(): void {
  flip(() => {
    prefer({ updateCheck: preferences.updateCheck === false, skippedUpdate: undefined });
    updateBar.hidden = true;
    checkUpdate();
  });
}

const applyFocusView = (): boolean => document.body.classList.toggle('focus-view', !!preferences.focusView);

function toggleFocusView(): void {
  flip(() => {
    prefer({ focusView: !preferences.focusView });
    applyFocusView();
  });
}

function openStyles(): void {
  const styles = state.styles.length ? state.styles : ['default'];
  const items = styles.map((name): Item => ({ label: name === 'default' ? 'Default' : name, checked: name === state.style, run: () => setStyle(name) }));
  const custom: Item[] = [{ label: 'Build a custom style', right: icon('right', 14), run: openStyleForm }];
  menu.open({ kind: 'styles', label: 'Output style', groups: [{ title: 'Output style', items }, { items: custom }], closed: () => input.focus() }, byId('commands'));
}

function setStyle(name: string): void {
  if (!state.alive) return showNotice('Start a session first.');
  state.style = name;
  post({ kind: 'setOutputStyle', value: name });
}
function drawUsage(): void {
  const usage = info.usage;
  drawUsageBar(usageBar, usage && !usage.error && usage.rate_limits_available !== false ? usageLimits(usage) : [], info.account ?? null, usageAt);
}
usageBar.addEventListener('click', () => openPanel('account'));
const stageMascot = perch(byId('perch'));
let quiet = false;
let quietTimer = 0;
const drawPerch = (): void => stageMascot(!state.ready || state.busy || cards.firstChild ? null : transcript.empty ? 'welcome' : quiet && byId('jump').hidden ? 'chat' : null);
function stir(): void {
  quiet = false;
  clearTimeout(quietTimer);
  quietTimer = window.setTimeout(() => {
    quiet = true;
    drawPerch();
  }, quietAfter);
}
for (const type of ['keydown', 'pointerdown', 'wheel']) {
  addEventListener(type, (event) => {
    if ((event.target as Element).closest?.('#perch')) return;
    stir();
    drawPerch();
  }, { capture: true, passive: true });
}
for (const type of ['pointerenter', 'focus']) usageBar.addEventListener(type, drawUsage);
setInterval(() => state.alive && document.visibilityState === 'visible' && post({ kind: 'usage' }), usageEvery);

function toggleUltracode(): void {
  flip(() => {
    state.ultracode = !state.ultracode;
    post({ kind: 'setUltracode', on: state.ultracode });
  });
}

function toggleSwitchOnFlag(): void {
  flip(() => {
    state.switchOnFlag = !state.switchOnFlag;
    prefer({ switchOnFlag: state.switchOnFlag });
    if (state.alive) post({ kind: 'setSwitchOnFlag', on: state.switchOnFlag });
  });
}

function exportSession(): void {
  void navigator.clipboard.writeText(transcript.asText()).then(() => showNotice('Session copied to the clipboard.'));
}

const inFolder = (path: string): string => (state.folder && path.toLowerCase().startsWith(`${state.folder.toLowerCase()}\\`) ? path.slice(state.folder.length + 1) : path);

function onChanges(items: { path: string; added: number; removed: number }[]): void {
  const id = state.sessionId;
  const show = (path: string): void => post({ kind: 'openChange', id, path });
  if (!items.length) return showNotice('No file changes to review in this session.');
  if (items.length === 1) return show(items[0]!.path);
  panel.open({ kind: 'changes', label: 'Changes', groups: [{ items: items.map((c): Item => ({ label: inFolder(c.path).split('\\').pop()!, detail: inFolder(c.path), right: counts(c.added, c.removed), run: () => show(c.path) })) }], tab: `${items.length} changed files`, filter: 'Search files…', empty: 'No matching files' }, changes);
}

let reviewed: (Turn & { line: HTMLElement; shown?: boolean }) | null = null;

function reviewTurn(turn: Turn, line: HTMLElement): void {
  if (panel.kind === 'changes') return panel.close();
  reviewed = { ...turn, line };
  askTurnChanges();
}

function askTurnChanges(): void {
  post({ kind: 'turnChanges', id: state.sessionId, prompt: reviewed!.prompt, next: reviewed!.next });
}

function onTurnChanges(items: TurnChange[]): void {
  const turn = reviewed!;
  const { prompt, next } = turn;
  const id = state.sessionId;
  if (!items.length && !turn.shown) return showNotice('Nothing is left of these changes.');
  const undo = (change: TurnChange): HTMLElement => {
    const button = h('button', { class: 'undo-change', click: (event: Event) => {
      event.stopPropagation();
      if (state.busy) return showNotice('Stop the reply before you undo a change.');
      if (change.created && !button.classList.contains('sure')) {
        button.classList.add('sure');
        button.textContent = 'Move to Recycle Bin?';
        return;
      }
      button.disabled = true;
      post({ kind: 'undoChange', id, prompt, next, path: change.path });
    } }, 'Undo');
    return button;
  };
  const groups = [{ items: items.map((c): Item => ({
    label: inFolder(c.path).split('\\').pop()!,
    detail: inFolder(c.path),
    right: h('span', { class: 'change-right' }, c.note ? h('span', { class: 'change-note' }, c.note) : null, counts(c.added, c.removed), c.note ? null : undo(c)),
    keepOpen: true,
    tip: c.note === 'too large' ? 'This file is too large to compare' : 'Compare',
    run: c.note === 'too large' ? undefined : () => post({ kind: 'openTurnChange', id, prompt, next, path: c.path }),
  })) }];
  if (turn.shown) return panel.update(groups);
  panel.open({ kind: 'changes', label: 'Changes of this reply', groups, top: turn.others ? h('div', { class: 'change-hint' }, 'Changes by commands and subagents are not included.') : undefined, tab: `${items.length} changed file${items.length === 1 ? '' : 's'}`, filter: 'Search files…', empty: 'No matching files', closed: () => void (turn.shown = false) }, turn.line);
  turn.shown = true;
}

function openBookmarks(): void {
  const items = bookmarks().map((b): Item => ({
    label: b.text.split('\n')[0]!.replace(/[*_`#]/g, ''),
    detail: b.title,
    run: () => {
      if (b.session === state.sessionId) transcript.reveal(b.id);
      else leave(() => openSession({ id: b.session, title: b.title }, b.id));
    },
  }));
  panel.open({ kind: 'sessions', label: 'Bookmarks', groups: [{ items }], tab: 'Bookmarks', filter: 'Search bookmarks…', empty: 'No saved responses yet' }, byId('bookmarks'));
}

function leave(then: () => void): void {
  if (rewinding?.restoring) return showNotice('Wait until the files are restored.');
  if (!state.busy) return then();
  showNotice(h('div', { class: 'setup' }, h('p', {}, 'A reply is still running. Leaving stops it.'), h('div', { class: 'card-buttons' }, h('button', { class: 'secondary', click: () => void (notice.hidden = true) }, 'Stay'), h('button', { class: 'primary', click: () => ((notice.hidden = true), then()) }, 'Stop and leave'))));
}

function typed(): void {
  const before = input.value.slice(0, input.selectionStart);
  const mention = /(?:^|\s)@([^\s]*)$/.exec(before);
  const command = /^\/(\S*)$/.exec(input.value);
  if (mention) {
    if (menu.kind !== 'files') menu.open({ kind: 'files', label: 'Files', groups: [], typed: true, empty: 'Searching…' });
    post({ kind: 'files', query: mention[1]! });
  } else if (command) {
    if (menu.kind !== 'commands') menu.open({ kind: 'commands', label: 'Commands', groups: commandGroups(), typed: true });
    menu.search(command[1]!);
  } else if (menu.kind === 'files' || menu.kind === 'commands') menu.close();
}

function onFiles(query: string, items: string[]): void {
  const before = input.value.slice(0, input.selectionStart);
  if (menu.kind !== 'files' || !before.endsWith(`@${query}`)) return;
  const pick = (path: string): void => {
    const start = input.selectionStart - query.length;
    input.setRangeText(/\s/.test(path) ? `"${path}" ` : `${path} `, start, input.selectionStart, 'end');
    input.focus();
  };
  menu.update([{ items: items.map((path): Item => ({ label: path.split('/').pop()!, detail: path, run: () => pick(path) })) }], ' ');
}

function insert(text: string): void {
  if (!text) return;
  const before = input.value.slice(0, input.selectionStart);
  input.setRangeText(before && !/\s$/.test(before) ? ` ${text}` : text, input.selectionStart, input.selectionEnd, 'end');
  input.focus();
}

function attach(files: Attachment[]): void {
  insert(files.map((file) => `${token(add(attached, file))} `).join(''));
  render();
}

function selectLink(back: boolean): void {
  const at = input.selectionStart;
  if (at !== input.selectionEnd) return;
  for (const file of attached) {
    const link = token(file.name);
    const from = input.value.lastIndexOf(link, back ? at - 1 : at);
    const to = from + link.length;
    if (from >= 0 && (back ? from < at && at <= to : from <= at && at < to)) return input.setSelectionRange(from, to);
  }
}

async function addImages(files: Iterable<File>): Promise<void> {
  const pictures: Attachment[] = [];
  for (const file of files) {
    if (!imageTypes.has(file.type)) continue;
    if (draft().files.length + pictures.length >= maxEmbedded) {
      showNotice(`A message can have up to ${maxEmbedded} pictures.`);
      break;
    }
    if (file.size > maxImage) {
      showNotice('Images can be up to 5 MB.');
      continue;
    }
    const url = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    pictures.push({ name: file.name || 'image.png', mediaType: file.type, data: url.slice(url.indexOf(',') + 1) });
  }
  attach(pictures);
}

let shownChips: Attachment[] = [];
function drawChips(): void {
  const { files } = draft();
  if (files.length === shownChips.length && files.every((file, i) => file === shownChips[i])) return;
  const remove = (file: Attachment): void => {
    setDraft({ text: input.value.replaceAll(`${token(file.name)} `, '').replaceAll(token(file.name), ''), files: attached.filter((other) => other !== file) });
    input.focus();
  };
  chips.hidden = !files.length;
  chips.replaceChildren(
    ...files.map((file) => h('span', { class: shownChips.includes(file) ? 'chip' : 'chip added-now' }, isPicture(file) ? picture(file) : icon('file', 14), h('span', { class: 'chip-name' }, file.name), h('button', { class: 'ghost', label: `Remove ${file.name}`, click: () => remove(file) }, icon('close', 12)))),
  );
  shownChips = files;
}

function editQueued(item: Queued): void {
  recall(item, () => {
    setDraft(join(item, draft()));
    input.focus();
  });
}

let shownQueue = 0;
function drawQueue(): void {
  queued.replaceChildren(
    ...queue.map((m, i) => {
      const action = (label: string, name: IconName, run: () => void): HTMLElement => {
        const button = h('button', { class: `ghost ${name}`, label, title: label, click: () => (run(), input.focus()) }, icon(name, 14));
        button.disabled = !!m.recalled;
        return button;
      };
      return h(
        'div',
        { class: i >= shownQueue ? 'queued added-now' : 'queued' },
        h('span', { class: 'queued-text' }, m.text || 'Image'),
        h(
          'div',
          { class: 'queued-side' },
          h('span', { class: 'queued-label' }, 'Queued'),
          h('div', { class: 'queued-actions' }, action('Remove from queue', 'trash', () => recall(m, () => {})), action('Edit', 'pencil', () => editQueued(m)), m.sent && action("Send now. Claude may stop what it's doing.", 'send', () => sendNow(m))),
        ),
      );
    }),
  );
  shownQueue = queue.length;
}

let previewed = '';
function previewEdit(id: string): void {
  if (id === previewed) return;
  if (previewed && !id) post({ kind: 'closePreview', id: previewed });
  if (id) post({ kind: 'previewEdit', id });
  previewed = id;
}

function drawCards(): void {
  const first = requests.entries().next().value;
  previewEdit(first && isEdit(first[1]) ? first[0] : '');
  if (!first) {
    const had = cards.firstChild;
    cards.replaceChildren();
    if (had && !dialogName()) input.focus();
    return;
  }
  const [id, request] = first;
  if (cards.dataset.id === id && cards.firstChild) return;
  menu.close();
  cards.dataset.id = id;
  const card: HTMLElement = isFlagged(request)
    ? flaggedCard(nameOf(request.payload?.originalModel), nameOf(request.payload?.fallbackModel), (choice) => answerFlagged(id, request, choice))
    : isForm(request)
    ? formCard(request, (action, content, link) => {
        if (link) post({ kind: 'openLink', url: link });
        post({ kind: 'answerForm', id, action, content });
        requests.delete(id);
        drawCards();
        render();
      })
    : requestCard(id, request, state.solution, !!model()?.supportsAutoMode, (waits) => {
        if (waits) {
          card.inert = true;
          return;
        }
        requests.delete(id);
        drawCards();
        render();
      });
  cards.replaceChildren(card, ...(!isFlagged(request) && request.tool_name === 'AskUserQuestion' ? [mascot()] : []));
  if (!input.value && !dialogName()) card.focus();
  scrollDown();
}

function interrupt(): void {
  if (state.stopping && state.between) {
    giveBack(() => true);
    rest();
    return render();
  }
  state.stopping = state.askedStop = true;
  aside.stop();
  post({ kind: 'interrupt' });
}

const nearBottom = (): boolean => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 60;
const scrollDown = (): void => void (scroller.scrollTop = scroller.scrollHeight);

const jump = byId('jump');
let unseen = false;
let jumping = false;
function drawJump(): void {
  jump.hidden = nearBottom();
  if (jump.hidden) unseen = false;
  jump.classList.toggle('fresh', unseen);
  jump.dataset.tip = jump.ariaLabel = unseen ? 'Jump to bottom: new messages' : 'Jump to bottom';
}

const suggestion = (): string => (preferences.suggestions === false || state.busy || state.away || !state.ready || input.value || cards.firstChild ? '' : state.suggestion);

function drawActive(): void {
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

const tint = byId('tint');
function drawTint(): void {
  tint.hidden = !/^\/btw(?:\s|$)/.test(input.value) || input.scrollTop > 4;
  if (tint.hidden) return;
  const { paddingLeft, paddingTop } = getComputedStyle(input);
  tint.style.left = `${input.offsetLeft + parseFloat(paddingLeft)}px`;
  tint.style.top = `${input.offsetTop + parseFloat(paddingTop) - input.scrollTop}px`;
}
input.addEventListener('scroll', drawTint);

function render(): void {
  drawTint();
  if (state.ready && state.folder) {
    drafts.save(state.folder, state.sessionId, draft());
    if (state.sessionId && !transcript.empty) rememberSession(state.folder, state.sessionId);
  }
  drawActive();
  drawChips();
  title.textContent = state.title || 'New session';
  byId('welcome').hidden = !transcript.empty || !state.ready;
  byId('wordmark').dataset.tip = state.folder ?? '';
  if (state.busy || cards.firstChild) stir();
  drawPerch();
  const showEffort = !!model()?.supportedEffortLevels && !!state.effort;
  pill.replaceChildren(h('span', {}, modelName()), ...(showEffort ? [h('span', { class: 'effort' }, effortNames[state.effort] ?? state.effort)] : []));
  const mode = modes.find((m) => m.value === state.mode) ?? modes[0]!;
  composer.dataset.mode = mode.value;
  modeButton.dataset.tip = `${mode.detail} (Shift+Tab)`;
  if (modeButton.dataset.shown !== mode.value) {
    const symbol = icon(mode.icon);
    if (modeButton.dataset.shown) symbol.classList.add('swap');
    modeButton.dataset.shown = mode.value;
    modeButton.replaceChildren(symbol, mode.label);
  }
  const suggested = suggestion();
  const ghost = byId('suggestion');
  ghost.hidden = !suggested;
  ghost.querySelector('span')!.textContent = suggested;
  input.ariaDescription = suggested ? `Suggestion: ${suggested}. Press Tab to use it.` : null;
  input.placeholder = suggested ? '' : state.away ? 'Open in a terminal' : state.busy ? 'Queue another message…' : 'Ask Claude';
  input.disabled = !state.ready || state.away;
  const stop = state.busy && !input.value.trim();
  const symbol = stop ? 'stop' : 'send';
  if (send.dataset.shown !== symbol) {
    send.dataset.shown = symbol;
    send.replaceChildren(icon(symbol));
    send.firstElementChild!.classList.add('swap');
  }
  send.setAttribute('aria-label', stop ? 'Stop' : state.busy ? 'Queue message' : 'Send message');
  send.dataset.tip = send.ariaLabel!;
  send.disabled = !state.ready || state.away || (!stop && !input.value.trim());
  working.hidden = !state.busy || requests.size > 0;
  if (!state.busy) {
    state.word = '';
    state.retry = null;
  }
  drawTime();
}

function drawTime(): void {
  if (state.busy) {
    const seconds = Math.floor((Date.now() - state.since) / 1000);
    working.querySelector('.seconds')!.textContent = state.retry ? retryText(state.retry, Date.now()) : `${spanText(seconds * 1000)}${state.thinking ? ` · thinking${state.thinkingTokens ? ` · ${tokensText(state.thinkingTokens)} tokens` : ''}` : ''}`;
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

byId('new').append(icon('plus'));
byId('history').append(icon('history'));
byId('bookmarks').append(icon('bookmark'));
byId('attach').append(icon('plus'));
byId('commands').append(icon('slash'));
byId('dictate').append(icon('mic'));

byId('new').addEventListener('click', () => leave(newSession));
byId('history').addEventListener('click', () => sessions.toggle());
changes.addEventListener('click', () => (panel.kind ? panel.close() : post({ kind: 'changes', id: state.sessionId })));
byId('bookmarks').addEventListener('click', () => (panel.kind ? panel.close() : openBookmarks()));
byId('attach').addEventListener('click', () => (menu.kind === 'attach' ? menu.close() : menu.open({ kind: 'attach', label: 'Add context', groups: [{ items: contextItems() }] }, byId('attach'))));
byId('commands').addEventListener('click', openCommands);
byId('tasks').addEventListener('click', openMap);
byId('context').addEventListener('click', openUsage);
byId('dictate').addEventListener('click', () => {
  input.focus();
  post({ kind: 'dictate' });
});
pill.addEventListener('click', openModels);
modeButton.addEventListener('click', openModes);
byId('active').addEventListener('click', () => {
  prefer({ share: preferences.share === false });
  drawActive();
});
send.addEventListener('click', () => (state.busy && !input.value.trim() ? interrupt() : submit()));
input.addEventListener('input', () => {
  typed();
  render();
});
input.addEventListener('keydown', (event) => {
  if (event.isComposing) return;
  const exact = event.key === 'Enter' && menu.untouched && !!commandPanels[/^\/([\w-]+)$/.exec(input.value.trim())?.[1] ?? ''];
  if (event.key === 'Backspace' || event.key === 'Delete') selectLink(event.key === 'Backspace');
  if (exact) menu.close();
  else if (menu.typed && menu.key(event)) return;
  if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    if (!event.repeat) submit();
  } else if (event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.altKey && suggestion()) {
    event.preventDefault();
    insert(state.suggestion.replace(/\s+/g, ' '));
    render();
  } else if (event.key === 'Tab' && event.shiftKey && !cards.firstChild) {
    event.preventDefault();
    setMode(modes[(modes.findIndex((m) => m.value === state.mode) + 1) % modes.length]!.value);
  } else if (event.key === 'ArrowUp' && !input.value && cards.firstChild) {
    event.preventDefault();
    cards.querySelector<HTMLElement>('.card')!.focus();
  } else if (event.key === 'Escape' && state.busy) interrupt();
});
input.addEventListener('focus', () => menu.kind && !menu.typed && menu.close());
input.addEventListener('paste', (event) => {
  const files = [...(event.clipboardData?.files ?? [])].filter((f) => imageTypes.has(f.type));
  if (!files.length) return;
  event.preventDefault();
  void addImages(files);
});
document.addEventListener('keydown', (event) => {
  if (!event.ctrlKey || event.shiftKey || event.altKey || event.code !== 'KeyF' || !byId('dialog-place').hidden) return;
  event.preventDefault();
  menu.close();
  panel.close();
  find.open();
});
document.addEventListener('dragover', (event) => event.preventDefault());
document.addEventListener('drop', (event) => {
  event.preventDefault();
  if (state.ready) void addImages(event.dataTransfer?.files ?? []);
});
document.addEventListener('click', (event) => {
  const href = (event.target as Element).closest?.('a[href]')?.getAttribute('href');
  if (!href) return;
  event.preventDefault();
  openTarget(href);
});
let pinned = true;
scroller.addEventListener('scroll', () => {
  pinned = nearBottom();
  drawJump();
});
jump.append(icon('bottom'));
jump.addEventListener('click', () => {
  jumping = true;
  scroller.scrollTo({ top: scroller.scrollHeight, behavior: calm() ? 'instant' : 'smooth' });
  input.focus({ preventScroll: true });
});
scroller.addEventListener('scrollend', () => {
  if (jumping) scrollDown();
  jumping = false;
});
for (const name of ['wheel', 'pointerdown', 'keydown']) document.addEventListener(name, () => (jumping = false), { capture: true, passive: true });
const jumpSize = new ResizeObserver(drawJump);
jumpSize.observe(byId('content'));
jumpSize.observe(scroller);
document.addEventListener('older', (event) => void (scroller.scrollTop += (event as CustomEvent<number>).detail));
document.addEventListener('grow', () => pinned && scrollDown());
new ResizeObserver(() => document.body.style.setProperty('--gutter', `${(scroller.offsetWidth - scroller.clientWidth) / 2}px`)).observe(scroller);
setInterval(drawTime, 1000);
setInterval(checkUpdate, 6 * 3_600_000);
addEventListener('focus', () => updating && checkUpdate());
startTips();
applyFocusView();
info.alive = () => state.alive;
info.draft = (text) => {
  input.value = text;
  input.dispatchEvent(new Event('input'));
  input.focus();
};
info.browser = () => state.browser;
map.main = () => ({ title: state.title || 'New session', detail: `${modelName()}${state.context?.totalTokens ? ` · ${tokensText(state.context.totalTokens)} tokens in context` : ''}`, busy: state.busy });
map.changed = (task) => transcript.taskChanged(task);
map.live = (tool, text) => transcript.liveOutput(tool, text);
map.command = (tool) => String(transcript.inputOf(tool)?.command ?? '');
usage.model = modelName;
usage.blocked = () => (state.away ? 'Continue the session here first' : state.busy ? 'Stop the reply first' : transcript.empty ? 'No messages yet' : undefined);
usage.compact = () => void (leftRewind() && deliver({ text: '/compact', files: [] }));
usage.memory = () => openPanel('memory');
info.browserDefault = (on) => {
  if (on !== undefined) prefer({ browserDefault: on });
  return !!preferences.browserDefault;
};
info.stylesFolder = () => state.stylesDir;
info.styled = (name) => {
  if (state.busy || backgroundTasks().length) return showNotice(`${name} is saved. New sessions in this project use it.`);
  if (state.ready && !state.away) start(transcript.empty ? undefined : state.sessionId || undefined);
  showNotice(`Now using the ${name} style.`);
};
listen(onHost);
render();
post({ kind: 'ready' });
