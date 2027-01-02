import { post } from '../host.ts';
import { openPanel } from '../panels/panels.ts';
import { openSetup } from '../panels/setup.ts';
import { byId, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { type Group, type Item } from '../ui/menu.ts';
import { actions, consults } from './advisers.ts';
import { openConsult, openConsultSettings } from './consult-menu.ts';
import { insert } from './draft.ts';
import { reportProblem, showNews } from './extension.ts';
import { forkBlock, forkSession } from './handover.ts';
import { effortItem, openModels, ultracodeItem } from './models.ts';
import { render } from './render.ts';
import { remoteBlock, showRemote, toggleRemoteAlways } from './remote.ts';
import { openRewind } from './rewind.ts';
import { submit } from './send.ts';
import { exportSession, leave, newSession, openBookmarks } from './session.ts';
import { newWorktree } from './worktree.ts';
import {
  knob,
  openStyles,
  toggleCtrlEnter,
  toggleEscStops,
  toggleFast,
  toggleFlash,
  toggleFocusView,
  toggleNotify,
  togglePinPrompt,
  toggleReadDebugger,
  toggleSaveAll,
  toggleSuggestions,
  toggleSwitchOnFlag,
  toggleUpdateCheck,
} from './settings.ts';
import { model, modelName, preferences, type SlashCommand, state } from './state.ts';
import { find, input, menu, transcript } from './view.ts';

export const contextItems = (): Item[] => [
  { label: 'Attach file', detail: 'From your computer', icon: 'upload', run: () => post({ kind: 'attach' }) },
  { label: 'Mention file', detail: 'From this project', icon: 'file', run: () => (insert('@'), input.dispatchEvent(new Event('input'))) },
  { label: 'Browse the web', detail: 'With Claude in Chrome', icon: 'globe', run: () => insert('@browser ') },
];

function rewindBlock(): string | undefined {
  if (state.busy) return 'Stop the reply first';
  return transcript.rewindable.length ? undefined : 'No messages yet';
}

export function commandGroups(): Group[] {
  const groups: Group[] = [
    {
      title: 'Context',
      items: contextItems().map((item) => ({
        ...item,
        icon: undefined,
        detail: undefined,
        label: item.label === 'Mention file' ? 'Mention file from this project' : item.label,
      })),
    },
    {
      title: 'Git',
      items: [
        { label: 'Review my changes', detail: 'Uncommitted changes', run: () => post({ kind: 'gitAsk', action: 'review' }) },
        { label: 'Write a commit message', detail: 'Nothing is committed', run: () => post({ kind: 'gitAsk', action: 'commit' }) },
        { label: 'New chat in a worktree…', detail: 'Its own copy and branch', run: newWorktree },
      ],
    },
    {
      title: 'Session',
      items: [
        { label: 'Rewind', detail: 'Code and conversation', off: rewindBlock(), run: openRewind },
        { label: 'Fork session', detail: '/fork', off: forkBlock(), run: forkSession },
        {
          label: 'Remote Control',
          detail: '/remote-control, /rc',
          right: remoteSign(),
          off: remoteBlock(),
          run: showRemote,
        },
        { label: 'Bookmarks', detail: 'Saved responses', run: openBookmarks },
        { label: 'Find in chat', detail: 'Ctrl+F', run: () => find.open() },
        { label: 'Export session', detail: 'Copy as text', run: exportSession },
        { label: 'Reopen closed chat', detail: 'Ctrl+Shift+T', run: () => post({ kind: 'reopenChat' }) },
        { label: 'Clear session', detail: 'Start a new session', run: () => leave(newSession) },
      ],
    },
    {
      title: 'Model',
      items: [
        { label: 'Switch model', right: model()?.displayName ?? modelName(), run: openModels },
        ...effortItem(),
        ...ultracodeItem('Run workflows'),
        {
          label: 'Toggle fast mode',
          right: state.fast ? 'On' : '',
          off: model()?.supportsFastMode ? undefined : 'This model has no fast mode',
          run: toggleFast,
        },
        {
          label: 'Switch models when a message is flagged',
          tip: 'Continue with another model instead of stopping',
          right: knob(state.switchOnFlag),
          keepOpen: true,
          run: toggleSwitchOnFlag,
        },
      ],
    },
    {
      title: 'Consult',
      items: [
        ...(consults() ? [{ label: 'Ask another AI', detail: '/consult', run: () => openConsult() }] : []),
        { label: 'Consult settings', detail: 'A second opinion from another AI', right: consults() ? 'On' : 'Off', run: openConsultSettings },
      ],
    },
    {
      title: 'Customize',
      items: [
        { label: 'MCP servers', detail: 'Connected tools', run: () => openPanel('mcp') },
        { label: 'Plugins', run: () => openPanel('plugins') },
        { label: 'Slash commands', run: () => openPanel('skills') },
        { label: 'Hooks', run: () => openPanel('hooks') },
        { label: 'Right-click actions', detail: 'Your own, for selected code', run: () => openPanel('actions') },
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
        {
          label: 'Focus view',
          detail: 'Hide tool calls',
          tip: 'Show only messages and results',
          right: knob(!!preferences.focusView),
          keepOpen: true,
          run: toggleFocusView,
        },
        {
          label: 'Keep your message at the top',
          tip: 'While you scroll through a long reply. Ctrl+Alt+Up and Ctrl+Alt+Down go to the message before and after',
          right: knob(preferences.pinPrompt !== false),
          keepOpen: true,
          run: togglePinPrompt,
        },
        {
          label: 'Suggest the next message',
          detail: 'Tab accepts it',
          tip: 'Show a likely next message in the empty box',
          right: knob(preferences.suggestions !== false),
          keepOpen: true,
          run: toggleSuggestions,
        },
        {
          label: 'Send with Ctrl+Enter',
          detail: 'Enter makes a new line',
          right: knob(!!preferences.ctrlEnter),
          keepOpen: true,
          run: toggleCtrlEnter,
        },
        {
          label: 'Esc stops Claude',
          tip: 'Esc still closes menus, questions and panels when this is off',
          right: knob(preferences.escStops !== false),
          keepOpen: true,
          run: toggleEscStops,
        },
        {
          label: 'Save all files before commands',
          tip: 'Otherwise shell commands may see the old text of unsaved files',
          right: knob(!!preferences.saveAll),
          keepOpen: true,
          run: toggleSaveAll,
        },
        {
          label: 'Let Claude read the debugger',
          tip: 'Claude can see where the program stopped. Variables are read only after you say yes, each time',
          right: knob(!!preferences.readDebugger),
          keepOpen: true,
          run: toggleReadDebugger,
        },
        {
          label: 'Flash when Claude needs you',
          tip: 'The taskbar button flashes when a reply is done or a question waits, and Visual Studio is not in front',
          right: knob(preferences.flash !== false),
          keepOpen: true,
          run: toggleFlash,
        },
        {
          label: 'Notify me when Claude needs you',
          tip: 'A Windows notification with the name of the chat, when Visual Studio is not in front. A click opens the chat',
          right: knob(!!preferences.notify),
          keepOpen: true,
          run: toggleNotify,
        },
        {
          label: 'Enable Remote Control for all sessions',
          tip: 'Every session is also on claude.ai/code and in the Claude mobile app',
          right: state.remoteAllowed ? knob(state.remoteAlways) : icon('lock', 13),
          off: state.remoteAllowed ? undefined : remoteBlock(),
          keepOpen: state.remoteAlways,
          run: toggleRemoteAlways,
        },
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
        { label: 'Check the setup', detail: 'Claude, sign-in, Git', run: openSetup },
        { label: "What's new", detail: 'In this version of the extension', run: showNews },
        { label: 'Report a problem', detail: 'Opens GitHub with your version numbers', run: reportProblem },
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
    {
      title: 'Slash commands',
      items: [...ownCommands(), ...state.commands].map((c): Item => ({
        label: `/${c.name}`,
        detail: c.description,
        run: () => runCommand(c),
      })),
    },
  ];
}

const ownCommands = (): SlashCommand[] =>
  [btw, ...(consults() ? [consult()] : [])].filter(({ name }) => !state.commands.some((command) => command.name === name));

const consult = (): SlashCommand => ({
  name: 'consult',
  description: 'Get a second opinion from another AI',
  argumentHint: `[${actions().map(({ id }) => id).join('|')}]`,
});
const btw: SlashCommand = { name: 'btw', description: 'Ask a quick side question without interrupting Claude', argumentHint: '<question>' };
export const updateCommands = (): void => menu.update(commandGroups(), /^\/(\S*)$/.exec(input.value)?.[1]);

export function openCommands(): void {
  if (menu.kind === 'commands') return menu.close();
  menu.open(
    { kind: 'commands', label: 'Commands', groups: commandGroups(), refresh: updateCommands, filter: 'Filter commands…', closed: () => input.focus() },
    byId('commands'),
  );
}

function remoteSign(): string | SVGSVGElement | undefined {
  if (!state.remoteAllowed) return icon('lock', 13);
  return state.remote === 'on' ? 'On' : undefined;
}

function runCommand(command: SlashCommand): void {
  input.value = `/${command.name}${command.argumentHint ? ' ' : ''}`;
  input.focus();
  if (!command.argumentHint) submit();
}
