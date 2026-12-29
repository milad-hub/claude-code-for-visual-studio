import { post } from '../host.ts';
import { openUsage, usage } from '../panels/context.ts';
import { openPanel } from '../panels/panels.ts';
import { info } from '../panels/shared.ts';
import { backgroundTasks, map, openMap } from '../panels/tasks.ts';
import { withQuote } from '../chat/quote-text.ts';
import { QuoteBar } from '../chat/quote.ts';
import { byId, h, tokensText } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { reviewTurn } from './review.ts';
import { consults } from './advisers.ts';
import { contextItems, openCommands } from './commands.ts';
import { startConsult, startConsulting, toggleConsultSelf } from './consult.ts';
import { changeConsult, openConsult } from './consult-menu.ts';
import { openModels, openModes } from './models.ts';
import { hand } from './deliver.ts';
import { showNotice } from './notice.ts';
import { drawActive, render } from './render.ts';
import { showRemote } from './remote.ts';
import { leftRewind } from './requests.ts';
import { previewRewind } from './rewind.ts';
import { drawRecent, leave, newSession, openBookmarks, openSession } from './session.ts';
import { modelName, prefer, preferences, state } from './state.ts';
import { start } from './turn.ts';
import { aside, changes, find, input, links, menu, modeButton, panel, pill, scroller, sessions, transcript } from './view.ts';

export function startButtons(): void {
  byId('new').append(icon('plus'));
  byId('history').append(icon('history'));
  byId('bookmarks').append(icon('bookmark'));
  byId('attach').append(icon('plus'));
  byId('commands').append(icon('slash'));
  byId('dictate').append(icon('mic'));

  byId('place').addEventListener('click', () => post({ kind: 'moveChat', editor: !state.inEditorArea }));
  byId('new').addEventListener('click', () => leave(newSession));
  byId('history').addEventListener('click', () => sessions.toggle());
  changes.addEventListener('click', () => (panel.kind ? panel.close() : post({ kind: 'changes', id: state.sessionId })));
  byId('bookmarks').addEventListener('click', () => (panel.kind ? panel.close() : openBookmarks()));
  byId('attach').addEventListener('click', () =>
    menu.kind === 'attach' ? menu.close() : menu.open({ kind: 'attach', label: 'Add context', groups: [{ items: contextItems() }] }, byId('attach')),
  );
  byId('commands').addEventListener('click', openCommands);
  byId('tasks').addEventListener('click', openMap);
  byId('context').addEventListener('click', openUsage);
  byId('remote').addEventListener('click', showRemote);
  byId('consult').append(icon('opinion', 14), h('span', { class: 'consult-name' }, 'Consult'), h('span', { class: 'switch' }));
  byId('consult').addEventListener('click', toggleConsultSelf);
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
}

export function connectView(): void {
  links.rewind = previewRewind;
  links.review = reviewTurn;
  links.start = start;
  links.open = (session, message, query) => {
    if (session.id !== state.sessionId || !message) return leave(() => openSession(session, message, query));
    transcript.reveal(message);
    find.look(query ?? '');
  };
  links.drawRecent = drawRecent;
  links.consult = startConsult;
  links.consultAgain = () => openConsult();
  links.consultChange = changeConsult;
  startConsulting();
}

function quote(text: string): void {
  input.value = withQuote(text, input.value);
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
  input.scrollTop = input.scrollHeight;
  render();
}

export function startQuotes(): void {
  const asks = [
    { label: 'Ask', name: 'Ask a side question', about: 'Ask a side question about it', run: (text: string) => aside.quote(text) },
    { label: 'Consult', name: 'Consult another AI', about: 'Ask another AI about it', on: consults, run: (text: string) => openConsult('ask', text) },
  ];
  document.body.append(new QuoteBar(transcript.el, scroller, () => !input.disabled, quote, asks).el);
}

export function connectPanels(): void {
  info.alive = () => state.alive;
  info.draft = (text) => {
    input.value = text;
    input.dispatchEvent(new Event('input'));
    input.focus();
  };
  info.browser = () => state.browser;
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
  map.main = () => {
    const tokens = state.context?.totalTokens;
    return { title: state.title || 'New session', detail: `${modelName()}${tokens ? ` · ${tokensText(tokens)} tokens in context` : ''}`, busy: state.busy };
  };
  map.changed = (task) => transcript.taskChanged(task);
  map.live = (tool, text) => transcript.liveOutput(tool, text);
  map.command = (tool) => String(transcript.inputOf(tool)?.command ?? '');
  usage.model = modelName;
  usage.blocked = () => {
    if (state.away) return 'Continue the session here first';
    if (state.busy) return 'Stop the reply first';
    return transcript.empty ? 'No messages yet' : undefined;
  };
  usage.compact = () => void (leftRewind() && hand({ text: '/compact', files: [] }));
  usage.memory = () => openPanel('memory');
}
