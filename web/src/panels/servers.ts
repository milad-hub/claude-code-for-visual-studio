import { type CliEvent, type McpProblem, post } from '../host.ts';
import { link, matches, note, row, section } from '../ui/dialog.ts';
import { type Child, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import {
  ask,
  button,
  dialogState,
  field,
  first,
  formButtons,
  headButton,
  https,
  labelled,
  loaded,
  redrawPanels,
  replies,
  save,
  scopes,
  select,
  show,
  waiting,
} from './shared.ts';

export const openServers = new Set<string>();
export const busyServers = new Set<string>();
export const removedServers = new Set<string>();
export const removing = new Set<string>();
let mcpProblems: McpProblem[] = [];

export function onMcpProblems(items: McpProblem[]): void {
  mcpProblems = items;
  redrawPanels();
}

export const onStarted = (): void => removedServers.clear();

function openServerForm(): void {
  const name = field('name', 'my-server');
  const target = field('target', '');
  const extra = field('extra', '', 3);
  const scope = select(
    'scope',
    'Available in',
    'local',
    [
      ['local', 'This project, only you'],
      ['project', 'This project, shared'],
      ['user', 'All your projects'],
    ],
    (value) => (shared.hidden = value !== 'project'),
  );
  const shared = note(
    'This is saved in .mcp.json, which your team shares. Do not type keys here. Write ${API_KEY} and set that variable on each computer.',
    'warn',
  );
  shared.hidden = true;
  const targetText = h('span', {}, '');
  const extraText = h('span', {}, '');
  const describe = (): void => {
    const local = transport.value === 'stdio';
    targetText.textContent = local ? 'Command' : 'URL';
    target.placeholder = local ? 'npx -y some-mcp-server' : 'https://example.com/mcp';
    extraText.textContent = local ? 'Environment variables (optional)' : 'Headers (optional)';
    extra.placeholder = local ? 'API_KEY=value' : 'Authorization: Bearer value';
  };
  const transport = select('transport', 'Type', 'http', [['http', 'HTTP'], ['sse', 'SSE'], ['stdio', 'Command on this computer']], describe);
  describe();
  const send = (): void => {
    if (!name.value.trim() || !target.value.trim() || dialogState.request) return;
    dialogState.request = save({
      kind: 'addMcp',
      name: name.value.trim(),
      scope: scope.value,
      transport: transport.value,
      target: target.value,
      extra: extra.value,
    });
    redrawPanels();
  };
  const form = [
    labelled('Name', name),
    labelled('Type', transport),
    h('label', { class: 'dialog-field' }, targetText, target),
    h('label', { class: 'dialog-field' }, extraText, extra),
    labelled('Available in', scope),
    shared,
    note('Only add servers you trust. A command runs on this computer.', 'quiet'),
  ];
  first(name);
  show({ name: 'mcp-add', title: 'Add MCP server', draw: () => [...form, formButtons('Add server', send, showServers)] });
}

const statuses: Record<string, [string, string]> = {
  connected: ['Connected', 'good'],
  pending: ['Connecting…', 'quiet'],
  'needs-auth': ['Needs sign-in', 'warn'],
  failed: ['Failed', 'bad'],
  disabled: ['Disabled', 'quiet'],
};

function badge(status: string): HTMLElement {
  const [text, kind] = statuses[status] ?? [status, 'quiet'];
  return h('span', { class: `badge ${kind}` }, h('i'), text);
}

function serverRow(server: CliEvent): HTMLElement {
  const name = String(server.name);
  const expanded = openServers.has(name);
  const head = row(
    `mcp:${name}`,
    name,
    null,
    h('span', { class: 'dialog-side' }, badge(busyServers.has(name) || removing.has(name) ? 'pending' : server.status), icon('right', 14)),
    () => {
      if (expanded) openServers.delete(name);
      else openServers.add(name);
      redrawPanels();
    },
  );
  head.setAttribute('aria-expanded', String(expanded));
  head.classList.toggle('open', expanded);
  if (!expanded) return head;
  const details = server.source === 'sdk'
    ? [note('Lets Claude use this Visual Studio window. It is part of the extension.', 'quiet')]
    : [serverFacts(server), serverProblem(server), h('div', { class: 'dialog-buttons' }, ...serverButtons(server, name))];
  return h('div', { class: 'dialog-group' }, head, h('div', { class: 'dialog-more' }, ...details));
}

function serverFacts({ transport, serverInfo }: CliEvent): Child {
  const version = serverInfo?.name && serverInfo?.version ? `${serverInfo.name} ${serverInfo.version}` : '';
  const facts = [transport, version].filter(Boolean).join(' · ');
  return facts && h('div', { class: 'dialog-detail' }, facts);
}

const serverProblem = ({ status, error }: CliEvent): Child => status === 'failed' && error && note(String(error), 'bad');

function serverButtons(server: CliEvent, name: string): Child[] {
  const off = server.status === 'disabled';
  const busy = busyServers.size + removing.size > 0;
  const act = (command: { kind: 'mcpReconnect'; name: string } | { kind: 'mcpToggle'; name: string; on: boolean }) => (): void => {
    busyServers.add(name);
    replies.delete('mcp_error');
    post(command);
    redrawPanels();
  };
  const reconnect = act({ kind: 'mcpReconnect', name });
  const flip = act({ kind: 'mcpToggle', name, on: off });
  const own = ['user', 'project', 'local'].includes(server.scope) && server.source !== 'plugin';
  return [
    server.status === 'needs-auth' && button('Sign in', () => signIn(server, name), 'dialog-button primary', false, `sign-in:${name}`),
    !off && button('Reconnect', reconnect, 'dialog-button', busy, `reconnect:${name}`),
    button(off ? 'Enable in this project' : 'Disable in this project', flip, 'dialog-button', busy, `switch:${name}`),
    own && removeButton(name, String(server.scope), busy),
  ];
}

function signIn(server: CliEvent, name: string): void {
  dialogState.message = 'Finish signing in with your browser, then choose Reconnect.';
  post({ kind: 'openTerminal', mcp: server.scope === 'claudeai' && !name.startsWith('claude.ai ') ? `claude.ai ${name}` : name });
  redrawPanels();
}

function removeButton(name: string, scope: string, busy: boolean): HTMLElement {
  const asked = dialogState.confirming === name;
  const remove = (): void => {
    dialogState.confirming = asked ? '' : name;
    if (asked) {
      removing.add(name);
      save({ kind: 'removeMcp', name, scope });
    }
    redrawPanels();
  };
  return button(asked ? 'Remove for good?' : 'Remove', remove, `dialog-button${asked ? ' danger' : ''}`, busy, `remove:${name}`);
}

function drawMcp(query: string): Child[] {
  const data = loaded('mcp_status');
  if (!data?.mcpServers) return waiting('mcp_status');
  const servers = (data.mcpServers as CliEvent[]).filter((s) => !removedServers.has(String(s.name)) && matches(query, s.name));
  const groups = new Map<string, CliEvent[]>(
    ['User', 'Project', 'Local', 'claude.ai', 'Plugin', 'Managed', 'Dynamic', 'This extension'].map((title) => [title, []]),
  );
  for (const server of servers) {
    const title = server.source === 'plugin' ? 'Plugin' : (scopes[server.source === 'sdk' ? 'sdk' : server.scope] ?? String(server.scope ?? 'Other'));
    groups.set(title, [...(groups.get(title) ?? []), server]);
  }
  const error = replies.get('mcp_error')?.text;
  const names = new Set((data.mcpServers as CliEvent[]).map((s) => s.name));
  const skipped = mcpProblems.filter((p) => !p.name || (!names.has(p.name) && matches(query, p.name)));
  return [
    error ? note(error, 'bad') : null,
    skipped.length
      ? section(`Not loaded (${skipped.length})`, ...skipped.map((p) => note(p.name ? `${p.name} (${scopes[p.scope]}): ${p.text}` : p.text, 'bad')))
      : null,
    ...[...groups].filter(([, list]) => list.length).map(([title, list]) => section(`${title} (${list.length})`, ...list.map(serverRow))),
    servers.length ? null : note(query ? 'No servers match.' : 'No MCP servers yet.', 'quiet'),
    data.connectorsPending ? note('Loading claude.ai connectors…', 'quiet') : null,
    link('Learn more about MCP', () => https('https://code.claude.com/docs/en/mcp')),
  ];
}

export function showServers(): void {
  ask('mcp_status');
  show({ name: 'mcp', title: 'MCP servers', action: headButton('Add server', openServerForm), filter: 'Filter servers…', draw: drawMcp });
}
