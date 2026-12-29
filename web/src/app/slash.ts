import { post } from '../host.ts';
import { openUsage } from '../panels/context.ts';
import { openPanel } from '../panels/panels.ts';
import { forkSession } from './handover.ts';
import { showRemote } from './remote.ts';
import { openStyles } from './settings.ts';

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
  'remote-control': () => showRemote(),
  rc: () => showRemote(),
  fork: () => forkSession(),
};
