import { post } from '../host.ts';
import { openUsage } from '../panels/context.ts';
import { openPanel } from '../panels/panels.ts';
import { byId, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { type Group, type Item } from '../ui/menu.ts';
import { insert, typed } from './composer.ts';
import { forkBlock, forkSession, remoteBlock, startRemote } from './handover.ts';
import { effortItem, openModels, ultracodeItem } from './models.ts';
import { render } from './render.ts';
import { openRewind } from './rewind.ts';
import { submit } from './send.ts';
import { exportSession, leave, newSession, openBookmarks } from './session.ts';
import { knob, openStyles, toggleFast, toggleFlash, toggleFocusView, toggleReadDebugger, toggleSaveAll, toggleSuggestions, toggleSwitchOnFlag, toggleUpdateCheck } from './settings.ts';
import { model, modelName, preferences, type SlashCommand, state } from './state.ts';
import { find, input, menu, transcript } from './view.ts';

export const commandPanels: Record<string, (() => void) | undefined> = {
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
  context: () => openUsage(),
  login: () => post({ kind: 'openTerminal', account: 'login' }),
  logout: () => openPanel('signout'),
  'remote-control': () => startRemote(),
  rc: () => startRemote(),
  fork: () => forkSession(),
};

export const contextItems = (): Item[] => [
  { label: 'Attach file', detail: 'From your computer', icon: 'upload', run: () => post({ kind: 'attach' }) },
  { label: 'Mention file', detail: 'From this project', icon: 'file', run: () => (insert('@'), typed()) },
  { label: 'Browse the web', detail: 'With Claude in Chrome', icon: 'globe', run: () => insert('@browser ') },
];

export function commandGroups(): Group[] {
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
export const updateCommands = (): void => menu.update(commandGroups(), /^\/(\S*)$/.exec(input.value)?.[1]);

export function openCommands(): void {
  if (menu.kind === 'commands') return menu.close();
  menu.open({ kind: 'commands', label: 'Commands', groups: commandGroups(), filter: 'Filter commands…', closed: () => input.focus() }, byId('commands'));
}

function runCommand(command: SlashCommand): void {
  input.value = `/${command.name}${command.argumentHint ? ' ' : ''}`;
  input.focus();
  if (!command.argumentHint) submit();
}
