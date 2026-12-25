import { drawEdited } from '../chat/cards.ts';
import { type HostMessage } from '../host.ts';
import { onHostError, onSaved } from '../panels/panels.ts';
import { onPluginResults, onPlugins, openOptionsForm } from '../panels/plugins.ts';
import { onMcpProblems, onStarted } from '../panels/servers.ts';
import { dialogName } from '../ui/dialog.ts';
import { onAsked } from './asked.ts';
import { onChanges, onTurnChanges, onUndone } from './changes.ts';
import { attach, onFiles } from './composer.ts';
import { onNotSent } from './deliver.ts';
import { drafts } from './draft.ts';
import { onCli } from './events.ts';
import { onFolderChanged, onState } from './folder.ts';
import { onHandedOff } from './handover.ts';
import { showNotice } from './notice.ts';
import { drawActive, drawPlace, render } from './render.ts';
import { onAnswered } from './requests.ts';
import { onExit, onHistory, onSessions } from './session.ts';
import { attached, state } from './state.ts';
import { onUpdate } from './updates.ts';
import { cards, input, sessions } from './view.ts';

export function onHost(message: HostMessage): void {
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
      if (message.id === state.sessionId) onTurnChanges(message.prompt, message.items);
      break;
    case 'undone':
      if (message.id === state.sessionId) onUndone(message.prompt, message.problem);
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
    case 'crash':
      onAsked(message);
      break;
    case 'place':
      drawPlace(message.editor);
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
