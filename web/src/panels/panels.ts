import { type CliEvent, post, type Saved } from '../host.ts';
import { closeDialog, dialogName } from '../ui/dialog.ts';
import { showActions } from './actions.ts';
import { drawAccount, drawSignOut } from './account.ts';
import { drawChrome } from './chrome.ts';
import { showHooks } from './hooks.ts';
import { showInstructions, showMemory } from './memory.ts';
import { showPermissions } from './permissions.ts';
import { busyPlugins, onPluginError, refreshPlugins, showPlugins } from './plugins.ts';
import { drawSandbox } from './sandbox.ts';
import { busyServers, openServers, removedServers, removing, showServers } from './servers.ts';
import { ask, dialogState, doneTexts, info, redrawPanels, replies, show } from './shared.ts';
import { drawSkills } from './skills.ts';
import { drawStatus } from './status.ts';

const panelNames = [
  'mcp_status',
  'get_hooks_listing',
  'get_memory_dialog',
  'get_sandbox_dialog',
  'get_skills_dialog',
  'get_status',
  'list_permission_rules',
  'get_chrome_dialog',
  'reload_plugins',
];

const connectTries = new Map<string, number>();

function connect(name: string): void {
  busyServers.add(name);
  post({ kind: 'mcpReconnect', name });
}

function connectAgain(error: unknown): boolean {
  const name = /^Server not found: (.+)$/.exec(String(error))?.[1] ?? '';
  const tries = connectTries.get(name) ?? 0;
  connectTries.delete(name);
  if (!tries) return false;
  connectTries.set(name, tries - 1);
  window.setTimeout(() => connectTries.has(name) && connect(name), 1000);
  return true;
}

export function onPanelReply(kind: string, response: CliEvent): boolean {
  if (kind === 'mcpReconnect' || kind === 'mcpToggle') {
    if (response.subtype === 'error') {
      if (kind === 'mcpReconnect' && connectAgain(response.error)) return true;
      busyServers.clear();
      replies.set('mcp_error', { text: String(response.error) });
    }
    if (kind === 'mcpReconnect') connectTries.clear();
    ask('mcp_status', false);
    redrawPanels();
    return true;
  }
  if (!panelNames.includes(kind)) return false;
  if (kind !== 'reload_plugins')
    replies.set(kind, response.subtype === 'error' ? { error: String(response.error ?? 'No answer.') } : (response.response ?? {}));
  if (kind === 'mcp_status') busyServers.clear();
  redrawPanels();
  return true;
}

export function onHostError(text: string): boolean {
  busyServers.clear();
  const loading = onPluginError(text);
  const name = dialogName();
  if (!name) return false;
  if (name !== 'plugins' || !loading) dialogState.problem = text;
  redrawPanels();
  return true;
}

const forms: Record<string, Panel | null> = {
  'mcp-add': 'mcp',
  'rule-add': 'permissions',
  'hook-add': 'hooks',
  'style-add': null,
  'action-add': 'actions',
  'plugin-options': 'plugins',
};

const savedChanges: Record<string, (name: string) => void> = {
  removeMcp: (name) => removedServers.add(name),
  addMcp: (name) => {
    removedServers.delete(name);
    openServers.add(name);
    connectTries.set(name, 8);
    connect(name);
  },
  addStyle: (name) => info.styled(name),
};

function trackChange(change: string, name: string, failed: boolean): void {
  if (change === 'removeMcp') {
    removing.delete(name);
    connectTries.delete(name);
  }
  if (!failed) savedChanges[change]?.(name);
}

function serverText(change: string, name: string | null): string {
  return change === 'removeMcp' ? `${name} is removed. Sessions already open keep it until they restart.` : `${name} is added.`;
}

export function onSaved({ request, change, panel, name, error }: Saved): boolean {
  const at = dialogName();
  const mine = dialogState.request === request && !!at && at in forms;
  if (mine) dialogState.request = 0;
  if (name) trackChange(change, name, !!error);
  const done = doneTexts.get(request) ?? '';
  doneTexts.delete(request);
  if (panel === 'plugins') busyPlugins.clear();
  if (!at) return false;
  if (mine && !error) {
    const back = forms[at];
    if (!back) return closeDialog(), true;
    openPanel(back);
  }
  showResult(panel, error ?? undefined, done, serverText(change, name), mine);
  if (!panelNames.includes(panel)) return true;
  ask(panel, false);
  if (!error) window.setTimeout(() => dialogName() && ask(panel, false), 1500);
  return true;
}

function showResult(panel: string, error: string | undefined, done: string, server: string, mine: boolean): void {
  const open = dialogName();
  if (open === 'plugins' && panel === 'plugins') {
    refreshPlugins(!mine || !!error);
    if (!error) dialogState.message = done;
  }
  if (error) dialogState.problem = error;
  else if (open === 'mcp' && panel === 'mcp_status') dialogState.message = server;
  redrawPanels();
}

type Panel =
  | 'mcp'
  | 'actions'
  | 'plugins'
  | 'skills'
  | 'hooks'
  | 'instructions'
  | 'memory'
  | 'permissions'
  | 'sandbox'
  | 'chrome'
  | 'account'
  | 'status'
  | 'signout';

export function openPanel(panel: Panel): void {
  switch (panel) {
    case 'mcp':
      return showServers();
    case 'plugins':
      return showPlugins();
    case 'actions':
      return showActions();
    case 'skills':
      ask('get_skills_dialog');
      return show({ name: panel, title: 'Slash commands', filter: 'Filter commands…', draw: drawSkills });
    case 'hooks':
      return showHooks();
    case 'instructions':
      return showInstructions();
    case 'memory':
      return showMemory();
    case 'permissions':
      return showPermissions();
    case 'sandbox':
      ask('get_sandbox_dialog');
      return show({ name: panel, title: 'Sandbox', draw: drawSandbox });
    case 'chrome':
      ask('get_chrome_dialog');
      return show({ name: panel, title: 'Claude in Chrome', draw: drawChrome });
    case 'account':
      if (info.alive()) post({ kind: 'usage', full: true });
      return show({ name: panel, title: 'Account and usage', draw: drawAccount });
    case 'status':
      ask('get_status');
      return show({ name: panel, title: 'Status', draw: drawStatus });
    case 'signout':
      return show({ name: panel, title: 'Sign out?', draw: drawSignOut });
  }
}
