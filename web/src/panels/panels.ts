import { type CliEvent, post, type Saved } from '../host.ts';
import { closeDialog, dialogName } from '../ui/dialog.ts';
import { drawAccount, drawSignOut } from './account.ts';
import { drawChrome } from './chrome.ts';
import { drawHooks, openHookForm } from './hooks.ts';
import { drawInstructions, drawMemory } from './memory.ts';
import { drawPermissions } from './permissions.ts';
import { busyPlugins, onPluginError, refreshPlugins, showPlugins } from './plugins.ts';
import { drawSandbox } from './sandbox.ts';
import { busyServers, drawMcp, openServerForm, openServers, removedServers, removing } from './servers.ts';
import { ask, dialogState, doneTexts, headButton, info, loaded, redrawPanels, replies, show } from './shared.ts';
import { drawSkills } from './skills.ts';
import { drawStatus } from './status.ts';

const panelNames = ['mcp_status', 'get_hooks_listing', 'get_memory_dialog', 'get_sandbox_dialog', 'get_skills_dialog', 'get_status', 'list_permission_rules', 'get_chrome_dialog', 'reload_plugins'];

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
  if (kind !== 'reload_plugins') replies.set(kind, response.subtype === 'error' ? { error: String(response.error ?? 'No answer.') } : (response.response ?? {}));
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

const forms: Record<string, Panel | null> = { 'mcp-add': 'mcp', 'rule-add': 'permissions', 'hook-add': 'hooks', 'style-add': null, 'plugin-options': 'plugins' };

export function onSaved({ request, change, panel, name, error }: Saved): boolean {
  const at = dialogName();
  const mine = dialogState.request === request && !!at && at in forms;
  if (mine) dialogState.request = 0;
  if (change === 'removeMcp' && name) {
    removing.delete(name);
    connectTries.delete(name);
  }
  if (!error && name && change === 'removeMcp') removedServers.add(name);
  if (!error && name && change === 'addMcp') {
    removedServers.delete(name);
    openServers.add(name);
    connectTries.set(name, 8);
    connect(name);
  }
  const done = doneTexts.get(request) ?? '';
  doneTexts.delete(request);
  if (panel === 'plugins') busyPlugins.clear();
  if (change === 'addStyle' && !error && name) info.styled(name);
  if (!at) return false;
  if (mine && !error) {
    const back = forms[at!];
    if (!back) return closeDialog(), true;
    openPanel(back);
  }
  if (dialogName() === 'plugins' && panel === 'plugins') {
    refreshPlugins(!mine || !!error);
    if (!error) dialogState.message = done;
  }
  if (error) dialogState.problem = error;
  else if (dialogName() === 'mcp' && panel === 'mcp_status') dialogState.message = change === 'removeMcp' ? `${name} is removed. Sessions already open keep it until they restart.` : `${name} is added.`;
  redrawPanels();
  if (!panelNames.includes(panel)) return true;
  ask(panel, false);
  if (!error) window.setTimeout(() => dialogName() && ask(panel, false), 1500);
  return true;
}

type Panel = 'mcp' | 'plugins' | 'skills' | 'hooks' | 'instructions' | 'memory' | 'permissions' | 'sandbox' | 'chrome' | 'account' | 'status' | 'signout';

export function openPanel(panel: Panel): void {
  switch (panel) {
    case 'mcp':
      ask('mcp_status');
      return show({ name: panel, title: 'MCP servers', action: headButton('Add server', openServerForm), filter: 'Filter servers…', draw: drawMcp });
    case 'plugins':
      return showPlugins();
    case 'skills':
      ask('get_skills_dialog');
      return show({ name: panel, title: 'Slash commands', filter: 'Filter commands…', draw: drawSkills });
    case 'hooks':
      ask('get_hooks_listing');
      return show({ name: panel, title: 'Hooks', action: headButton('Add hook', () => loaded('get_hooks_listing') && openHookForm()), draw: drawHooks });
    case 'instructions':
      ask('get_memory_dialog');
      return show({ name: panel, title: 'Instructions', draw: drawInstructions });
    case 'memory':
      ask('get_memory_dialog');
      return show({ name: panel, title: 'Memory', draw: drawMemory });
    case 'permissions':
      ask('list_permission_rules');
      return show({ name: panel, title: 'Permission rules', filter: 'Filter rules…', draw: drawPermissions });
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
