import { drawEdited, focusCard } from '../chat/cards.ts';
import { onPaths } from '../chat/paths.ts';
import { type HostMessage } from '../host.ts';
import { onOwnActions } from '../panels/actions.ts';
import { onHostError, onSaved } from '../panels/panels.ts';
import { onPluginResults, onPlugins, openOptionsForm } from '../panels/plugins.ts';
import { onMcpProblems, onStarted } from '../panels/servers.ts';
import { dialogName } from '../ui/dialog.ts';
import { aimAt } from '../ui/insert-code.ts';
import { onAsked } from './asked.ts';
import { onChanges } from './changes.ts';
import { onAdvisers, onModels, onTried } from './consult-menu.ts';
import { attach, onFiles, onGitItems } from './composer.ts';
import { onNotSent } from './deliver.ts';
import { drafts } from './draft.ts';
import { onCli } from './events.ts';
import { onFolderChanged, onSetupFound, onState } from './folder.ts';
import { onHandedOff } from './handover.ts';
import { showNotice } from './notice.ts';
import { drawActive, drawPlace, render } from './render.ts';
import { onAnswered } from './requests.ts';
import { onTurnChanges, onUndone } from './review.ts';
import { onSameFile } from './same-file.ts';
import { onExit, onHistory, onSessions } from './session.ts';
import { attached, state } from './state.ts';
import { onUpdate } from './updates.ts';
import { cards, consult, input, sessions } from './view.ts';
import { onWorktreeFailed, onWorktreeWork } from './worktree.ts';

type Of<K extends HostMessage['kind']> = Extract<HostMessage, { kind: K }>;

const here = (id: string): boolean => id === state.sessionId;

const handlers: { [K in HostMessage['kind']]: (message: Of<K>) => void } = {
  state: onState,
  worktreeWork: onWorktreeWork,
  worktreeFailed: ({ text }) => onWorktreeFailed(text),
  focus: () => {
    if (dialogName()) return;
    const card = cards.querySelector<HTMLElement>('.card');
    if (card) focusCard(card);
    else input.focus();
  },
  edited: ({ id, state: edited }) => {
    if (cards.dataset.id === id) drawEdited(cards, edited);
  },
  answered: ({ id, problem }) => onAnswered(id, problem),
  active: ({ file, editor }) => {
    aimAt(editor ?? null);
    state.active = file;
    drawActive();
  },
  folderChanged: ({ folder, solution }) => {
    state.solution = solution ?? '';
    onFolderChanged(folder);
  },
  started: ({ run }) => {
    state.run = run;
    onStarted();
  },
  cli: ({ run, event }) => {
    if (run === state.run) onCli(event);
  },
  sameFile: (message) => {
    if (message.run === state.run) onSameFile(message);
  },
  exit: ({ run, code, error }) => {
    if (run === state.run) onExit(code, error);
  },
  history: ({ id, records, partial }) => {
    if (id === state.restoring) onHistory(records, !!partial);
  },
  sessions: ({ items, archived }) => onSessions(items, archived),
  chatStates: ({ states }) => sessions.show(states),
  sessionMatch: (step) => sessions.found(step),
  sessionDone: (message) => {
    if (message.action === 'delete' && state.folder) drafts.forget(state.folder, message.done);
    sessions.done(message);
  },
  changes: ({ id, items }) => {
    if (here(id)) onChanges(items);
  },
  turnChanges: ({ id, prompt, items, others }) => {
    if (here(id)) onTurnChanges(prompt, items, others);
  },
  undone: ({ id, prompt, problem }) => {
    if (here(id)) onUndone(prompt, problem);
  },
  title: ({ id, title }) => {
    if (here(id)) state.title = title;
    render();
  },
  handedOff: ({ id }) => {
    if (here(id)) onHandedOff();
  },
  files: ({ query, items }) => onFiles(query, items),
  paths: ({ request, files }) => onPaths(request, files),
  gitItems: ({ items }) => onGitItems(items),
  gitAsked: onAsked,
  mcpProblems: ({ items }) => onMcpProblems(items),
  plugins: ({ items, markets }) => onPlugins(items, markets),
  pluginResults: ({ query, total, items }) => onPluginResults(query, total, items),
  pluginOptions: ({ name, options }) => openOptionsForm(name, options),
  ownActions: ({ items }) => onOwnActions(items),
  saved: (message) => {
    if (message.error && message.change === 'setRemoteAlways') state.remoteAlways = !state.remoteAlways;
    if (!onSaved(message) && message.error) showNotice(message.error);
  },
  filesRead: ({ files }) => {
    for (const { path, mediaType, data } of files) Object.assign(attached.find((file) => file.path === path && !file.from) ?? {}, { mediaType, data });
    render();
  },
  attached: ({ files }) => attach(files),
  notSent: ({ id, text }) => onNotSent(id, text),
  code: onAsked,
  errors: onAsked,
  output: onAsked,
  crash: onAsked,
  place: drawPlace,
  about: ({ host }) => void (state.host = host),
  theme: (message) => {
    const { dataset, style } = document.documentElement;
    for (const name of ['background', 'text', 'link', 'highlight', 'button'] as const) style.setProperty(`--${name}`, message[name]);
    dataset.theme = message.dark ? 'dark' : 'light';
    for (const [name, font] of [['--own-mono', message.codeFont], ['--own-sans', message.textFont]] as const) {
      if (font) style.setProperty(name, JSON.stringify(font));
      else style.removeProperty(name);
    }
  },
  update: ({ current, newer }) => onUpdate(current, newer),
  setup: onSetupFound,
  advisers: (message) => onAdvisers(message),
  adviserModels: (message) => onModels(message),
  adviserTried: (message) => onTried(message),
  consultStarted: (message) => consult.started(message),
  consultNews: (message) => consult.news(message),
  consultEnded: (message) => consult.ended(message),
  consultMissed: () => consult.missed(),
  error: ({ text }) => {
    if (!onHostError(text)) showNotice(text);
  },
};

export function onHost(message: HostMessage): void {
  const handle = handlers[message.kind] as ((message: HostMessage) => void) | undefined;
  handle?.(message);
}
