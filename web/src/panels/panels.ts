import { closeDialog, dialogName, type Dialog, link, matches, note, redrawDialog, row, section, showDialog, toggle } from '../ui/dialog.ts';
import { h, timeText, type Child } from '../ui/dom.ts';
import { post, type CliEvent, type Command, type McpProblem, type PluginAction, type Saved } from '../host.ts';
import { icon } from '../ui/icons.ts';

export const info = {
  alive: (): boolean => false,
  browser: (): boolean => false,
  browserDefault: (_on?: boolean): boolean => false,
  styled: (_name: string): void => {},
  stylesFolder: (): string => '',
  account: null as CliEvent | null,
  usage: null as CliEvent | null,
  draft: (_text: string): void => {},
};
let period: 'day' | 'week' = 'day';

const panelNames = ['mcp_status', 'get_hooks_listing', 'get_memory_dialog', 'get_sandbox_dialog', 'get_skills_dialog', 'get_status', 'list_permission_rules', 'get_chrome_dialog', 'reload_plugins'];
const replies = new Map<string, CliEvent>();
const openServers = new Set<string>();
const busyServers = new Set<string>();
const removedServers = new Set<string>();
const removing = new Set<string>();
const busyPlugins = new Set<string>();
let plugins: CliEvent[] | null = null;
let mcpProblems: McpProblem[] = [];
let markets: CliEvent[] = [];
let found: { query: string; total: number; items: CliEvent[] } | null = null;
let searched: string | null = null;
let searchTimer = 0;
let pluginTab: 'plugins' | 'builtin' | 'markets' = 'plugins';
let opened = '';
const doneTexts = new Map<number, string>();
let pluginError = '';
let problem = '';
let message = '';
let requests = 0;
let formRequest = 0;
let confirming = '';

const redraw = (): void => {
  const name = dialogName();
  if (name) redrawDialog(name);
};

const https = (url: unknown): void => {
  if (typeof url === 'string' && url.startsWith('https://')) post({ kind: 'openLink', url });
};

function button(text: string, run: () => void, style = 'dialog-button', disabled = false, key = ''): HTMLElement {
  const el = h('button', { class: style, click: run }, text);
  el.disabled = disabled;
  if (key) el.dataset.key = key;
  return el;
}

function ask(name: string, fresh = true): void {
  if (fresh) replies.delete(name);
  if (info.alive()) post({ kind: 'panel', name });
  else replies.set(name, { error: 'Start a session first.' });
}

function loaded(name: string): CliEvent | null {
  const data = replies.get(name);
  return data && !data.error ? data : null;
}

function waiting(name: string): Child[] {
  const error = replies.get(name)?.error;
  return [note(error ? `Could not load this. ${error}` : 'Loading…', error ? 'bad' : 'quiet')];
}

export function onPanelReply(kind: string, response: CliEvent): boolean {
  if (kind === 'mcpReconnect' || kind === 'mcpToggle') {
    if (response.subtype === 'error') {
      busyServers.clear();
      replies.set('mcp_error', { text: String(response.error) });
    }
    ask('mcp_status', false);
    redraw();
    return true;
  }
  if (!panelNames.includes(kind)) return false;
  if (kind !== 'reload_plugins') replies.set(kind, response.subtype === 'error' ? { error: String(response.error ?? 'No answer.') } : (response.response ?? {}));
  if (kind === 'mcp_status') busyServers.clear();
  redraw();
  return true;
}

export function onMcpProblems(items: McpProblem[]): void {
  mcpProblems = items;
  redraw();
}

export function onPlugins(items: CliEvent[], sources: CliEvent[]): void {
  plugins = items;
  markets = sources;
  pluginError = '';
  redraw();
}

export function onHostError(text: string): boolean {
  busyPlugins.clear();
  busyServers.clear();
  if (!plugins) pluginError = text;
  const name = dialogName();
  if (!name) return false;
  if (name !== 'plugins' || plugins) problem = text;
  redraw();
  return true;
}

export const onStarted = (): void => removedServers.clear();

type Unsent<T> = T extends { request: number } ? Omit<T, 'request'> : never;

function save(command: Unsent<Command>): number {
  problem = '';
  message = '';
  requests += 1;
  post({ ...command, request: requests } as Command);
  return requests;
}

const forms: Record<string, Panel | null> = { 'mcp-add': 'mcp', 'rule-add': 'permissions', 'hook-add': 'hooks', 'style-add': null, 'plugin-options': 'plugins' };

export function onSaved({ request, change, panel, name, error }: Saved): boolean {
  const at = dialogName();
  const mine = formRequest === request && !!at && at in forms;
  if (mine) formRequest = 0;
  if (change === 'removeMcp' && name) removing.delete(name);
  if (!error && name && change === 'removeMcp') removedServers.add(name);
  if (!error && name && change === 'addMcp') {
    removedServers.delete(name);
    openServers.add(name);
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
    opened = '';
    searched = null;
    if (!mine || error) post({ kind: 'plugins' });
    if (!error) message = done;
  }
  if (error) problem = error;
  else if (dialogName() === 'mcp' && panel === 'mcp_status') message = change === 'removeMcp' ? `${name} is removed. Sessions already open keep it until they restart.` : `${name} is added.`;
  redraw();
  if (!panelNames.includes(panel)) return true;
  ask(panel, false);
  if (!error) window.setTimeout(() => dialogName() && ask(panel, false), 1500);
  return true;
}

const kinds: Record<string, [string, string, string]> = {
  command: ['Command', 'command', 'npm run lint'],
  http: ['URL', 'url', 'https://example.com/hook'],
  prompt: ['Prompt', 'prompt', 'Block any command that reads .env files'],
  agent: ['Agent prompt', 'prompt', 'Check that all tests pass. $ARGUMENTS'],
};
const promptEvents = new Set(['PermissionDenied', 'PermissionRequest', 'PostToolBatch', 'PostToolUse', 'PostToolUseFailure', 'PreToolUse', 'Stop', 'SubagentStop', 'TaskCompleted', 'TaskCreated', 'TeammateIdle', 'UserPromptExpansion', 'UserPromptSubmit']);
const typesFor = (event: string): string[] => (event === 'Setup' || event === 'SessionStart' ? ['command'] : promptEvents.has(event) ? ['command', 'http', 'prompt'] : ['command', 'http']);
const canEdit = (hook: CliEvent): boolean => !!hook.editable?.config && places.some(([id]) => id === hook.source);
const hookSource = (hook: CliEvent): string => String(hook.sourceLabel ?? hook.source ?? '').split(' (')[0]!.replace(/ settings$/, '');

function openHook(hook: CliEvent): void {
  if (canEdit(hook) && kinds[hook.editable.config.type]) return openHookForm(hook);
  const fact = (label: string, value: unknown): Child[] => (value ? [h('dt', {}, label), h('dd', {}, String(value))] : []);
  show({
    name: 'hook',
    title: `${hook.event} hook`,
    draw: () => [
      h('dl', { class: 'dialog-facts' }, ...fact('Matcher', hook.matcher), ...fact('Source', hookSource(hook)), ...fact('Plugin', hook.pluginName), ...fact('Type', hook.type), ...fact('Timeout', hook.timeout && `${hook.timeout} seconds`)),
      h('pre', { class: 'dialog-code' }, String(hook.commandText ?? hook.displayText ?? '')),
      canEdit(hook) ? null : note(hook.source === 'pluginHook' ? 'This hook comes from a plugin. Turn the plugin off to stop it.' : 'This hook cannot be changed here.', 'quiet'),
      h('div', { class: 'dialog-buttons dialog-form-end' }, canEdit(hook) ? removeHook(hook) : null, button('Back', () => openPanel('hooks'))),
    ],
  });
}

function removeHook(hook: CliEvent): HTMLElement {
  const sure = confirming === 'hook';
  const run = (): void => {
    if (formRequest) return;
    if (sure) formRequest = save({ kind: 'removeHook', source: String(hook.source), event: String(hook.event), matcher: String(hook.editable.matcher ?? ''), hook: hook.editable.config });
    confirming = sure ? '' : 'hook';
    redraw();
  };
  return button(sure ? 'Remove for good?' : 'Remove', run, `dialog-button${sure ? ' danger' : ''}`, formRequest > 0, 'remove');
}

function openHookForm(hook?: CliEvent): void {
  const config = (hook?.editable.config ?? { type: 'command' }) as CliEvent;
  const data = loaded('get_hooks_listing');
  const catalog = ((data?.eventCatalog ?? data?.events ?? []) as CliEvent[]).map((e) => ({ name: String(e.name), summary: String(e.summary ?? ''), matches: e.supportsMatcher !== false }));
  const event = select('event', 'Event', String(hook?.event ?? 'PreToolUse'), catalog.map((e) => [e.name, e.name]), () => describe());
  event.disabled = !!hook;
  const summary = h('span', { class: 'dialog-detail' });
  const matcher = field('matcher', 'Edit|Write');
  matcher.value = String(hook?.editable.matcher ?? '');
  const matcherField = labelled('Matcher (optional)', matcher, 'Which tools or events it runs for. Empty means all.');
  const type = select('type', 'Type', config.type, Object.entries(kinds).map(([id, [text]]) => [id, text]), () => describe());
  const value = field('value', '', 3);
  value.value = String(config[kinds[config.type]![1]] ?? '');
  const valueText = h('span');
  const timeout = field('timeout', 'Default');
  timeout.value = config.timeout ? String(config.timeout) : '';
  timeout.inputMode = 'numeric';
  const source = select('source', 'Save in', String(hook?.source ?? 'localSettings'), places);
  source.disabled = !!hook;
  function describe(): void {
    const picked = catalog.find((e) => e.name === event.value);
    summary.textContent = picked?.summary ?? '';
    matcherField.hidden = picked?.matches === false && !matcher.value;
    const allowed = typesFor(event.value);
    for (const option of type.options) option.hidden = option.disabled = !allowed.includes(option.value) && option.value !== config.type;
    if (type.selectedOptions[0]?.disabled) type.value = 'command';
    valueText.textContent = kinds[type.value]![0];
    value.placeholder = kinds[type.value]![2];
  }
  describe();
  const send = (): void => {
    if (formRequest) return;
    const seconds = Number(timeout.value.trim());
    if (!value.value.trim() || (timeout.value.trim() && !(seconds > 0))) {
      problem = value.value.trim() ? 'The timeout is a number of seconds.' : 'Write what the hook runs.';
      return redraw();
    }
    const { timeout: _, ...rest } = config;
    const base = type.value === config.type ? rest : {};
    const next = { ...base, type: type.value, [kinds[type.value]![1]]: value.value.trim(), ...(timeout.value.trim() ? { timeout: seconds } : {}) };
    formRequest = save({ kind: 'saveHook', source: source.value, event: event.value, matcher: matcherField.hidden ? '' : matcher.value, hook: next, ...(hook ? { oldMatcher: String(hook.editable.matcher ?? ''), oldHook: config } : {}) });
    redraw();
  };
  const form = [
    h('label', { class: 'dialog-field' }, h('span', {}, 'Event'), event, summary),
    matcherField,
    labelled('Type', type),
    h('label', { class: 'dialog-field' }, valueText, value),
    labelled('Timeout in seconds (optional)', timeout),
    labelled('Save in', source),
    note('Hooks run by themselves with your account. Only add commands you trust.', 'quiet'),
  ];
  first(hook ? value : event);
  show({
    name: 'hook-add',
    title: hook ? 'Edit hook' : 'Add hook',
    draw: () => [...form, h('div', { class: 'dialog-form-row' }, formButtons(hook ? 'Save' : 'Add hook', send, () => openPanel('hooks')), hook ? removeHook(hook) : null)],
  });
}

export function openStyleForm(): void {
  const name = field('name', 'Diagrams first');
  const description = field('description', 'Lead every explanation with a diagram');
  const instructions = field('instructions', 'When explaining code, start with a diagram, then explain in prose.', 7);
  let keep = true;
  const project = select('source', 'Save in', 'user', [['user', 'All your projects'], ['project', 'This project, shared']]);
  const send = (): void => {
    if (formRequest) return;
    if (!name.value.trim() || !instructions.value.trim()) {
      problem = name.value.trim() ? 'Write the instructions for the style.' : 'Give the style a name.';
      return redraw();
    }
    formRequest = save({ kind: 'addStyle', name: name.value.trim(), description: description.value, instructions: instructions.value, keepCoding: keep, project: project.value === 'project' });
    redraw();
  };
  const form = [labelled('Name', name), labelled('Description (optional)', description), labelled('Instructions', instructions)];
  first(name);
  show({
    name: 'style-add',
    title: 'Build a custom style',
    draw: () => [
      ...form,
      row('keep', 'Keep coding instructions', 'Claude keeps its normal way of working on code. Turn off for work that is not coding.', toggle('keep-switch', keep, 'Keep coding instructions', () => {
        keep = !keep;
        redraw();
      })),
      labelled('Save in', project),
      note('The style is chosen for this project when you save. The session restarts to load it and keeps the conversation.', 'quiet'),
      h('div', { class: 'dialog-form-row' }, formButtons('Save and use', send, () => closeDialog()), info.stylesFolder() ? button('Open styles folder', () => post({ kind: 'openFolder', path: info.stylesFolder() })) : null),
    ],
  });
}

function select(key: string, label: string, value: string, options: [string, string][], change?: (value: string) => void): HTMLSelectElement {
  const el = h('select', { class: 'dialog-select', label }, ...options.map(([id, text]) => {
    const option = h('option', {}, text);
    option.value = id;
    return option;
  }));
  el.value = value;
  el.dataset.key = key;
  if (change) el.addEventListener('change', () => change(el.value));
  return el;
}

function field(key: string, placeholder: string, lines = 1): HTMLInputElement | HTMLTextAreaElement {
  const el = lines > 1 ? h('textarea', { class: 'dialog-input' }) : h('input', { class: 'dialog-input' });
  if (el instanceof HTMLTextAreaElement) el.rows = lines;
  el.placeholder = placeholder;
  el.spellcheck = false;
  el.dataset.key = key;
  return el;
}

const labelled = (text: string, el: HTMLElement, hint = ''): HTMLElement => h('label', { class: 'dialog-field' }, h('span', {}, text), el, hint ? h('span', { class: 'dialog-detail' }, hint) : null);

const headButton = (text: string, run: () => void): HTMLElement => h('button', { class: 'dialog-add', click: run }, icon('plus', 16), text);

const places: [string, string][] = [
  ['localSettings', 'This project, only you'],
  ['projectSettings', 'This project, shared'],
  ['userSettings', 'All your projects'],
];

function openRuleForm(behavior: 'allow' | 'ask' | 'deny'): void {
  const rule = field('rule', 'Bash(npm test *)');
  const source = select('source', 'Save in', 'localSettings', places);
  const send = (): void => {
    if (!rule.value.trim() || formRequest) return;
    formRequest = save({ kind: 'addRule', source: source.value, behavior, rule: rule.value });
    redraw();
  };
  rule.addEventListener('keydown', (e) => {
    const event = e as KeyboardEvent;
    if (event.key === 'Enter' && !event.isComposing && !event.repeat) send();
  });
  const form = [
    labelled('Rule', rule, 'A tool name, or a tool and a pattern: Bash(npm test *), Edit(src/**), WebFetch'),
    labelled('Save in', source),
  ];
  first(rule);
  show({ name: 'rule-add', title: `Add ${behavior} rule`, draw: () => [...form, formButtons('Add rule', send, () => openPanel('permissions'))] });
}

const formButtons = (text: string, send: () => void, back: () => void): HTMLElement => h('div', { class: 'dialog-buttons dialog-form-end' }, button(formRequest ? 'Saving…' : text, send, 'dialog-button primary', formRequest > 0, 'send'), button('Cancel', back));

function openServerForm(): void {
  const name = field('name', 'my-server');
  const target = field('target', '');
  const extra = field('extra', '', 3);
  const scope = select('scope', 'Available in', 'local', [['local', 'This project, only you'], ['project', 'This project, shared'], ['user', 'All your projects']], (value) => (shared.hidden = value !== 'project'));
  const shared = note('This is saved in .mcp.json, which your team shares. Do not type keys here. Write ${API_KEY} and set that variable on each computer.', 'warn');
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
    if (!name.value.trim() || !target.value.trim() || formRequest) return;
    formRequest = save({ kind: 'addMcp', name: name.value.trim(), scope: scope.value, transport: transport.value, target: target.value, extra: extra.value });
    redraw();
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
  show({ name: 'mcp-add', title: 'Add MCP server', draw: () => [...form, formButtons('Add server', send, () => openPanel('mcp'))] });
}

function show(dialog: Dialog): void {
  formRequest = 0;
  confirming = '';
  problem = '';
  message = '';
  showDialog({ ...dialog, draw: (query) => [problem ? note(problem, 'bad') : null, message ? note(message, 'quiet') : null, ...dialog.draw(query)] });
}

export const redrawPanels = redraw;

const scopes: Record<string, string> = { user: 'User', project: 'Project', local: 'Local', claudeai: 'claude.ai', 'claude.ai': 'claude.ai', plugin: 'Plugin', sdk: 'This extension', dynamic: 'Dynamic', enterprise: 'Managed', managed: 'Managed' };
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
  const head = row(`mcp:${name}`, name, null, h('span', { class: 'dialog-side' }, badge(busyServers.has(name) || removing.has(name) ? 'pending' : server.status), icon('right', 14)), () => {
    if (expanded) openServers.delete(name);
    else openServers.add(name);
    redraw();
  });
  head.setAttribute('aria-expanded', String(expanded));
  head.classList.toggle('open', expanded);
  if (!expanded) return head;
  const builtIn = server.source === 'sdk';
  const off = server.status === 'disabled';
  const busy = busyServers.size + removing.size > 0;
  const act = (kind: 'mcpReconnect' | 'mcpToggle', on?: boolean) => () => {
    busyServers.add(name);
    replies.delete('mcp_error');
    post(kind === 'mcpToggle' ? { kind, name, on: !!on } : { kind, name });
    redraw();
  };
  const own = ['user', 'project', 'local'].includes(server.scope) && server.source !== 'plugin';
  const login = (): void => {
    message = 'Finish signing in with your browser, then choose Reconnect.';
    post({ kind: 'openTerminal', mcp: server.scope === 'claudeai' && !name.startsWith('claude.ai ') ? `claude.ai ${name}` : name });
    redraw();
  };
  const remove = (): void => {
    if (confirming !== name) {
      confirming = name;
      return redraw();
    }
    confirming = '';
    removing.add(name);
    save({ kind: 'removeMcp', name, scope: String(server.scope) });
    redraw();
  };
  const facts = [server.transport, server.serverInfo?.name && server.serverInfo?.version ? `${server.serverInfo.name} ${server.serverInfo.version}` : ''].filter(Boolean).join(' · ');
  return h(
    'div',
    { class: 'dialog-group' },
    head,
    h(
      'div',
      { class: 'dialog-more' },
      builtIn ? note('Lets Claude use this Visual Studio window. It is part of the extension.', 'quiet') : null,
      facts && !builtIn ? h('div', { class: 'dialog-detail' }, facts) : null,
      server.status === 'failed' && server.error ? note(String(server.error), 'bad') : null,
      builtIn ? null : h('div', { class: 'dialog-buttons' }, server.status === 'needs-auth' ? button('Sign in', login, 'dialog-button primary', false, `sign-in:${name}`) : null, off ? null : button('Reconnect', act('mcpReconnect'), 'dialog-button', busy, `reconnect:${name}`), button(off ? 'Enable in this project' : 'Disable in this project', act('mcpToggle', off), 'dialog-button', busy, `switch:${name}`), own ? button(confirming === name ? 'Remove for good?' : 'Remove', remove, `dialog-button${confirming === name ? ' danger' : ''}`, busy, `remove:${name}`) : null),
    ),
  );
}

function drawMcp(query: string): Child[] {
  const data = loaded('mcp_status');
  if (!data?.mcpServers) return waiting('mcp_status');
  const servers = (data.mcpServers as CliEvent[]).filter((s) => !removedServers.has(String(s.name)) && matches(query, s.name));
  const groups = new Map<string, CliEvent[]>(['User', 'Project', 'Local', 'claude.ai', 'Plugin', 'Managed', 'Dynamic', 'This extension'].map((title) => [title, []]));
  for (const server of servers) {
    const title = server.source === 'plugin' ? 'Plugin' : (scopes[server.source === 'sdk' ? 'sdk' : server.scope] ?? String(server.scope ?? 'Other'));
    groups.set(title, [...(groups.get(title) ?? []), server]);
  }
  const error = replies.get('mcp_error')?.text;
  const names = new Set((data.mcpServers as CliEvent[]).map((s) => s.name));
  const skipped = mcpProblems.filter((p) => !p.name || (!names.has(p.name) && matches(query, p.name)));
  return [
    error ? note(error, 'bad') : null,
    skipped.length ? section(`Not loaded (${skipped.length})`, ...skipped.map((p) => note(p.name ? `${p.name} (${scopes[p.scope]}): ${p.text}` : p.text, 'bad'))) : null,
    ...[...groups].filter(([, list]) => list.length).map(([title, list]) => section(`${title} (${list.length})`, ...list.map(serverRow))),
    servers.length ? null : note(query ? 'No servers match.' : 'No MCP servers yet.', 'quiet'),
    data.connectorsPending ? note('Loading claude.ai connectors…', 'quiet') : null,
    link('Learn more about MCP', () => https('https://code.claude.com/docs/en/mcp')),
  ];
}

const shortVersion = (version: unknown): string => (typeof version !== 'string' || !version ? '' : /^[0-9a-f]{12,}$/.test(version) ? `version ${version.slice(0, 7)}` : `v${version}`);

const isBuiltIn = (plugin: CliEvent): boolean => String(plugin.id).endsWith('@builtin');
const pluginName = (id: string): string => id.split('@')[0]!;

function showPlugins(): void {
  if (dialogName() !== 'plugin-options') pluginTab = 'plugins';
  if (!busyPlugins.size) plugins = null;
  found = null;
  searched = null;
  opened = '';
  const tabs = h('div', { class: 'dialog-tabs', role: 'tablist' });
  const source = field('market', 'owner/repository, web address or folder');
  source.setAttribute('aria-label', 'Marketplace to add');
  source.addEventListener('keydown', (e) => {
    const event = e as KeyboardEvent;
    if (event.key === 'Enter' && !event.isComposing && !event.repeat) addMarket(source);
  });
  post({ kind: 'plugins' });
  show({
    name: 'plugins',
    title: 'Plugins',
    top: tabs,
    filter: 'Search plugins…',
    draw: (query) => {
      drawTabs(tabs);
      const search = tabs.nextElementSibling as HTMLElement | null;
      if (search) search.hidden = pluginTab !== 'plugins';
      if (!plugins) return [note(pluginError ? `Could not load plugins. ${pluginError}` : 'Loading…', pluginError ? 'bad' : 'quiet')];
      return pluginTab === 'markets' ? drawMarkets(source) : pluginTab === 'builtin' ? drawBuiltIn() : drawPlugins(query);
    },
  });
}

function drawTabs(tabs: HTMLElement): void {
  const list = plugins ?? [];
  const items: [typeof pluginTab, string, number][] = [
    ['plugins', 'Plugins', list.filter((p) => !isBuiltIn(p)).length],
    ['builtin', 'Built-in', list.filter(isBuiltIn).length],
    ['markets', 'Marketplaces', markets.length],
  ];
  const focused = tabs.contains(document.activeElement);
  tabs.replaceChildren(
    ...items.map(([id, text, count]) => {
      const el = h('button', { class: 'dialog-tab', role: 'tab', click: () => pick(id) }, text, plugins ? h('span', { class: 'dialog-count' }, String(count)) : null);
      el.setAttribute('aria-selected', String(id === pluginTab));
      el.tabIndex = id === pluginTab ? 0 : -1;
      el.addEventListener('keydown', (event) => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        pick(items[(items.findIndex(([other]) => other === id) + step + items.length) % items.length]![0]);
      });
      return el;
    }),
  );
  if (focused) tabs.querySelector<HTMLElement>('[aria-selected="true"]')!.focus();
  function pick(id: typeof pluginTab): void {
    pluginTab = id;
    opened = confirming = problem = message = '';
    redraw();
  }
}

function changePlugin(action: PluginAction, name: string, scope: string, done: string): void {
  if (busyPlugins.size) return;
  busyPlugins.add(name);
  confirming = '';
  doneTexts.set(save({ kind: 'pluginChange', action, name, scope }), done);
  redraw();
}

function sure(key: string, text: string, question: string, run: () => void): HTMLElement {
  const asked = confirming === key;
  return button(asked ? question : text, () => {
    if (asked) return run();
    confirming = key;
    redraw();
  }, `dialog-button${asked ? ' danger' : ''}`, busyPlugins.size > 0, key);
}

function pluginRow(plugin: CliEvent, builtIn = false): HTMLElement {
  const id = String(plugin.id);
  const market = id.split('@')[1];
  const name = String((builtIn && plugin.displayName) || pluginName(id));
  const scope = String(plugin.scope);
  const own = scope in { user: 1, project: 1, local: 1 };
  const busy = busyPlugins.size > 0;
  const expanded = opened === id;
  const detail = builtIn ? String(plugin.summary ?? '') : [market ? `from ${market}` : '', shortVersion(plugin.version), scopes[scope] ?? scope].filter(Boolean).join(' · ');
  const flip = (): void => {
    if (scope === 'project' && plugin.enabled) {
      opened = id;
      confirming = `off:${id}`;
      return redraw();
    }
    changePlugin(plugin.enabled ? 'disable' : 'enable', id, !plugin.enabled && plugin.projectEnabled ? 'local' : scope, '');
  };
  const notes = (Array.isArray(plugin.notes) ? plugin.notes : []).map((n: unknown) => h('span', { class: 'dialog-warn' }, String(n)));
  const more = h('button', { class: 'ghost dialog-dots', label: `More actions for ${name}`, click: () => {
    opened = expanded ? '' : id;
    confirming = '';
    redraw();
  } }, '…');
  more.dataset.key = `more:${id}`;
  more.setAttribute('aria-expanded', String(expanded));
  const hasMore = own && (!builtIn || plugin.hasUserConfig);
  const head = row(`plugin:${id}`, name, h('span', { class: 'stack' }, busyPlugins.has(id) ? 'Working…' : detail, ...notes), h('span', { class: 'dialog-side' }, toggle(`switch:${id}`, !!plugin.enabled, `${name} ${plugin.enabled ? 'on' : 'off'}`, flip, busy || !own), hasMore ? more : null));
  if (!expanded) return head;
  const actions = confirming === `off:${id}`
    ? [
        button('Disable for me', () => changePlugin('disable', id, 'local', `${name} is off for you in this project.`), 'dialog-button', busy, `off-me:${id}`),
        button('Disable for everyone', () => changePlugin('disable', id, 'project', `${name} is off for everyone in this project.`), 'dialog-button', busy, `off-all:${id}`),
      ]
    : [
        builtIn ? null : button('Update', () => changePlugin('update', id, scope, `${name} is up to date.`), 'dialog-button', busy, `update:${id}`),
        plugin.hasUserConfig ? button('Configure options', () => post({ kind: 'pluginOptions', name: id }), 'dialog-button', busy, `options:${id}`) : null,
        builtIn ? null : sure(`uninstall:${id}`, 'Uninstall', scope === 'project' ? 'Uninstall for everyone?' : 'Uninstall for good?', () => changePlugin('uninstall', id, scope, `${name} is uninstalled.`)),
      ];
  return h('div', { class: 'dialog-group' }, head, h('div', { class: 'dialog-more' }, confirming === `off:${id}` ? h('div', { class: 'dialog-detail' }, 'This project’s shared settings turn this plugin on.') : null, h('div', { class: 'dialog-buttons' }, ...actions)));
}

export function onPluginResults(query: string, total: number, items: CliEvent[]): void {
  if (query !== searched) return;
  found = { query, total, items };
  if (dialogName() === 'plugins') redraw();
}

function drawPlugins(query: string): Child[] {
  if (searched !== query) {
    searched = query;
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => post({ kind: 'pluginSearch', query }), query ? 250 : 0);
  }
  const all = plugins!.filter((p) => !isBuiltIn(p));
  const list = all.filter((p) => matches(query, p.id));
  const installed = new Set(all.map((p) => p.id));
  const available = (found?.items ?? []).filter((p) => !installed.has(p.pluginId));
  return [
    list.length ? section('Installed', ...list.map((p) => pluginRow(p))) : query ? null : note('No plugins installed.', 'quiet'),
    section('Available', found?.query !== query ? note(found ? 'Searching…' : 'Loading…', 'quiet') : null, ...available.map(availableRow), found?.query === query && !available.length ? note(query ? 'No other plugins match.' : 'No plugins to show. Add a marketplace first.', 'quiet') : null, found?.query === query && found.total > found.items.length ? note(`Showing ${found.items.length} of ${found.total}. Search to narrow the list.`, 'quiet') : null),
    link('Learn more about plugins', () => https('https://code.claude.com/docs/en/plugins')),
  ];
}

function availableRow(plugin: CliEvent): HTMLElement {
  const id = String(plugin.pluginId);
  const name = String(plugin.name);
  const busy = busyPlugins.size > 0;
  const expanded = opened === id;
  const installs = Number(plugin.installCount) || 0;
  const meta = [`from ${plugin.marketplaceName}`, installs ? `${installs.toLocaleString()} installs` : ''].filter(Boolean).join(' · ');
  const head = row(`available:${id}`, name, h('span', { class: 'stack' }, h('span', { class: 'clamp' }, String(plugin.description ?? '')), h('span', { class: 'dialog-meta' }, meta)), button(busyPlugins.has(id) ? 'Installing…' : 'Install', () => {
    opened = expanded ? '' : id;
    redraw();
  }, 'dialog-button', busy, `install:${id}`));
  if (!expanded) return head;
  const into = (scope: string, text: string): HTMLElement => button(text, () => changePlugin('install', id, scope, `${name} is installed.`), 'dialog-button', busy, `into-${scope}:${id}`);
  return h('div', { class: 'dialog-group' }, head, h('div', { class: 'dialog-more' }, h('div', { class: 'dialog-detail' }, 'Plugins can run code on this computer. Only install ones you trust. Install for:'), h('div', { class: 'dialog-buttons' }, into('user', 'All your projects'), into('project', 'This project, shared'), into('local', 'This project, only you'))));
}

function drawBuiltIn(): Child[] {
  const list = plugins!.filter(isBuiltIn);
  return [section('Built-in', ...list.map((p) => pluginRow(p, true))), list.length ? null : note('No built-in plugins.', 'quiet'), note('These come with Claude Code. A change applies to every session.', 'quiet')];
}

function addMarket(source: HTMLInputElement | HTMLTextAreaElement): void {
  const value = source.value.trim();
  if (value) changePlugin('addMarket', value, '', 'The marketplace is added.');
}

function drawMarkets(source: HTMLInputElement | HTMLTextAreaElement): Child[] {
  const busy = busyPlugins.size > 0;
  if (message === 'The marketplace is added.') source.value = '';
  return [
    h('div', { class: 'dialog-market' }, source, button(busy && busyPlugins.has(source.value.trim()) ? 'Adding…' : 'Add', () => addMarket(source), 'dialog-button primary', busy, 'add-market')),
    ...markets.map((market) => {
      const name = String(market.name);
      const key = `market:${name}`;
      const from = plugins!.filter((p) => String(p.id).endsWith(`@${name}`)).map((p) => pluginName(String(p.id)));
      return h(
        'div',
        { class: 'dialog-group' },
        row(name, name, busyPlugins.has(name) ? 'Working…' : String(market.repo ?? market.url ?? market.path ?? market.source ?? ''), h('span', { class: 'dialog-side' }, button('Update', () => changePlugin('refreshMarket', name, '', `${name} is updated.`), 'dialog-button', busy, `refresh:${name}`), sure(key, 'Remove', 'Remove for good?', () => changePlugin('removeMarket', name, '', `${name} is removed.`)))),
        confirming === key && from.length ? note(`This can also uninstall: ${from.join(', ')}.`, 'warn') : null,
      );
    }),
    markets.length ? null : note('No marketplaces yet.', 'quiet'),
    note('Only add marketplaces you trust. Their plugins can run code on this computer.', 'quiet'),
  ];
}

export function openOptionsForm(name: string, options: CliEvent): void {
  if (dialogName() !== 'plugins') return;
  const schema = (options.schema ?? {}) as Record<string, CliEvent>;
  const start = (options.inputs ?? {}) as Record<string, string>;
  const inputs = Object.entries(schema).map(([key, option]) => {
    const choices = (options.choices?.[key] ?? []) as string[];
    const value = String(start[key] ?? '');
    const text = String(option.title ?? key) + (option.required ? '' : ' (optional)');
    const el = choices.length ? select(`option:${key}`, text, value, [...(choices.includes(value) ? [] : [[value, value || 'Not set'] as [string, string]]), ...choices.map((c): [string, string] => [c, c === 'true' ? 'On' : c === 'false' ? 'Off' : c])]) : field(`option:${key}`, option.sensitive && options.configured?.includes(key) ? '(unchanged)' : '');
    if (el instanceof HTMLInputElement) {
      el.value = value;
      if (option.sensitive) {
        el.type = 'password';
        el.autocomplete = 'off';
      }
    }
    return { key, el, value, form: labelled(text, el, String(option.description ?? '')) };
  });
  const send = (): void => {
    if (formRequest) return;
    const values = Object.fromEntries(inputs.filter((i) => i.el.value !== i.value).map((i) => [i.key, i.el.value]));
    if (!Object.keys(values).length) return openPanel('plugins');
    formRequest = save({ kind: 'setPluginOptions', name, values });
    doneTexts.set(formRequest, 'The options are saved.');
    redraw();
  };
  if (inputs[0]) first(inputs[0].el);
  show({ name: 'plugin-options', title: `${options.displayName ?? pluginName(name)} options`, draw: () => [...inputs.map((i) => i.form), inputs.length ? null : note('This plugin has no options.', 'quiet'), formButtons('Save', send, () => openPanel('plugins'))] });
}

const skillStates: [string, string][] = [['on', 'On'], ['name-only', 'Name only'], ['user-invocable-only', 'User only'], ['off', 'Off']];
const sources: Record<string, string> = { userSettings: 'User', projectSettings: 'Project', localSettings: 'Local', policySettings: 'Managed', flagSettings: 'Session', cliArg: 'Command line', session: 'Session' };

function drawSkills(query: string): Child[] {
  const data = loaded('get_skills_dialog');
  if (!data?.skills) return waiting('get_skills_dialog');
  const skills = (data.skills as CliEvent[]).filter((s) => matches(query, s.name, s.display_name, s.description));
  return [
    ...skills.map((skill) => {
      const meta = [skill.source, skill.tokens ? `~${skill.tokens} tokens` : ''].filter(Boolean).join(' · ');
      const state = skillStates.find(([id]) => id === skill.state)?.[1];
      const pick = select(`state:${skill.name}`, `${skill.name} state`, String(skill.state), skillStates, (value) => {
        skill.state = value;
        save({ kind: 'setSkill', name: String(skill.name), value });
      });
      return row(`skill:${skill.name}`, `/${skill.display_name ?? skill.name}`, h('span', { class: 'stack' }, h('span', { class: 'clamp' }, String(skill.description ?? '')), h('span', { class: 'dialog-meta' }, meta)), skill.source === 'plugin' || !state ? (state && skill.state !== 'on' ? h('span', { class: 'dialog-state' }, state) : null) : pick);
    }),
    skills.length ? null : note('No commands match.', 'quiet'),
  ];
}

function drawHooks(): Child[] {
  const data = loaded('get_hooks_listing');
  if (!data?.events) return waiting('get_hooks_listing');
  const hooks = (data.hooks ?? []) as CliEvent[];
  const events = (data.events as CliEvent[]).filter((e) => hooks.some((hook) => hook.event === e.name));
  return [
    data.policy?.allDisabled ? note('Hooks are turned off by your organization.', 'warn') : null,
    ...events.map((event) =>
      section(
        h('span', { class: 'dialog-event' }, event.name, h('span', { class: 'dialog-detail' }, event.summary)),
        ...hooks
          .filter((hook) => hook.event === event.name)
          .map((hook, i) => row(`hook:${event.name}:${i}`, h('code', { class: 'clamp' }, String(hook.displayText ?? '')), [hookSource(hook), hook.matcher ? `Matcher: ${hook.matcher}` : ''].filter(Boolean).join(' · '), icon('right', 14), () => openHook(hook))),
      ),
    ),
    events.length ? null : note('No hooks yet.', 'quiet'),
    link('Learn more about hooks', () => https('https://code.claude.com/docs/en/hooks')),
  ];
}

function drawInstructions(): Child[] {
  const data = loaded('get_memory_dialog');
  if (!data?.files) return waiting('get_memory_dialog');
  return (data.files as CliEvent[])
    .filter((file) => file.kind === 'user' || file.kind === 'project')
    .map((file) => {
      const where = file.kind === 'user' ? '~/.claude/CLAUDE.md' : './CLAUDE.md';
      return row(`file:${file.kind}`, file.label ?? (file.kind === 'user' ? 'User instructions' : 'Project instructions'), file.exists ? `Saved in ${where}` : `Create ${where}`, null, () => {
        post({ kind: 'openClaudeFile', which: file.kind });
        closeDialog(false);
      });
    });
}

function drawMemory(): Child[] {
  const data = loaded('get_memory_dialog');
  if (!data?.files) return waiting('get_memory_dialog');
  const memories = (data.memories ?? []) as CliEvent[];
  const auto = data.auto_memory ?? {};
  return [
    row('auto', 'Auto-memory', auto.toggleable ? 'Lets Claude keep notes between sessions. Sets the default for all projects.' : String(auto.status ?? ''), auto.toggleable
      ? toggle('auto-switch', !!auto.enabled, 'Auto-memory', () => {
          auto.enabled = !auto.enabled;
          save({ kind: 'setAutoMemory', on: auto.enabled });
          redraw();
        })
      : h('span', { class: 'dialog-state' }, auto.enabled ? 'On' : 'Off')),
    row('instructions', 'Instructions', 'Edit CLAUDE.md files', icon('right', 14), () => openPanel('instructions')),
    memories.length
      ? section(
          'Memories',
          ...memories.map((m, i) => {
            const path = typeof m.path === 'string' ? m.path : '';
            return row(`memory:${i}`, String(m.label ?? m.name ?? path.split(/[\\/]/).pop() ?? ''), m.description, null, path ? () => post({ kind: 'openFile', path }) : undefined);
          }),
        )
      : note('No memories saved for this project yet.', 'quiet'),
    ...((data.folders ?? []) as CliEvent[]).map((folder, i) => row(`folder:${i}`, String(folder.label ?? 'Open folder'), folder.description || null, icon('right', 14), () => post({ kind: 'openFolder', path: String(folder.path) }))),
  ];
}

function drawPermissions(query: string): Child[] {
  const data = loaded('list_permission_rules');
  const rules = data?.state?.rules as CliEvent[] | undefined;
  if (!rules) return waiting('list_permission_rules');
  const shown = rules.filter((r) => matches(query, r.rule, r.description?.prefix, r.description?.emphasis));
  const groups = (['allow', 'ask', 'deny'] as const).map((behavior) => [behavior, shown.filter((r) => r.behavior === behavior)] as const).filter(([, list]) => list.length || !query);
  const titles = { allow: 'Allow', ask: 'Ask', deny: 'Deny' };
  return [
    ...groups.map(([behavior, list]) => {
      const children: Child[] = [];
      let from = '';
      for (const [i, rule] of list.entries()) {
        const source = sources[rule.source] ?? rule.source;
        if (source !== from) children.push(h('div', { class: 'dialog-sub' }, `From ${String(source).toLowerCase()} settings`));
        from = source;
        const description = rule.description ? h('span', {}, rule.description.prefix ?? '', rule.description.emphasis ? h('strong', {}, rule.description.emphasis) : null) : null;
        const editable = rule.editability === 'persistent' && places.some(([id]) => id === rule.source);
        const remove = button('Remove', () => {
          rules.splice(rules.indexOf(rule), 1);
          save({ kind: 'removeRule', source: String(rule.source), behavior, rule: String(rule.rule) });
          redraw();
        }, 'dialog-button', false, `remove:${behavior}:${rule.source}:${rule.rule}`);
        remove.setAttribute('aria-label', `Remove ${behavior} rule ${rule.rule}`);
        children.push(row(`rule:${behavior}:${i}`, h('code', {}, String(rule.rule)), description, editable ? remove : null));
      }
      return section(h('span', { class: 'dialog-heading' }, `${titles[behavior]} (${list.length})`, headButton('Add rule', () => openRuleForm(behavior))), ...children);
    }),
    shown.length ? null : note(query ? 'No rules match.' : 'No permission rules yet.', 'quiet'),
    link('Open user settings file', () => {
      post({ kind: 'openClaudeFile', which: 'settings' });
      closeDialog(false);
    }),
  ];
}

function drawSandbox(): Child[] {
  const data = loaded('get_sandbox_dialog');
  if (!data) return waiting('get_sandbox_dialog');
  if (!data.supported) return [note(h('span', { class: 'dialog-side' }, icon('warning', 16), data.unsupported_reason === 'platform' ? 'Sandboxing is not available on this platform.' : `Sandboxing is not available here (${data.unsupported_reason}).`), 'box')];
  return [
    row('enabled', 'Sandbox', data.locked ? 'Set by your organization' : 'Runs commands with file and network limits', h('span', { class: 'dialog-state' }, data.enabled ? 'On' : 'Off')),
    data.mode ? row('mode', 'Mode', String(data.mode)) : null,
    link('Learn more about sandboxing', () => https('https://code.claude.com/docs/en/sandboxing')),
  ];
}

function drawChrome(): Child[] {
  const data = loaded('get_chrome_dialog');
  if (!data) return waiting('get_chrome_dialog');
  const facts = h(
    'dl',
    { class: 'dialog-facts' },
    h('dt', {}, 'This session'),
    h('dd', { class: info.browser() ? 'good' : 'quiet' }, info.browser() ? 'Enabled' : 'Disabled'),
    h('dt', {}, 'Extension'),
    h('dd', { class: data.installed ? 'good' : 'quiet' }, data.connected ? 'Connected' : data.installed ? 'Installed' : 'Not installed'),
  );
  const urls = data.urls ?? {};
  return [
    !data.allowed || !data.subscriber ? note('Claude in Chrome needs a paid Claude plan.', 'warn') : null,
    facts,
    h('div', { class: 'dialog-buttons column-buttons' }, ...(data.installed ? [button('Manage permissions', () => https(urls.permissions)), button('Reconnect extension', () => https(urls.reconnect))] : [button('Install extension', () => https(urls.install))])),
    note('Site permissions are set in the Chrome extension. They control which sites Claude can browse, click, and type on.', 'quiet'),
    h('div', { class: 'dialog-section' }, row('default', 'Enabled by default', 'When on, new sessions started here connect to Chrome, which uses more context. When off, a session connects when you use @browser. This does not change the setting other Claude Code apps use.', toggle('default-switch', info.browserDefault(), 'Enabled by default', () => {
      info.browserDefault(!info.browserDefault());
      redraw();
    }, !data.allowed || !data.subscriber))),
    link('Learn more about Claude in Chrome', () => https('https://code.claude.com/docs/en/chrome')),
  ];
}

const limitNames: Record<string, string> = { session: '5-hour limit', weekly_all: 'Weekly limit', weekly_opus: 'Weekly Opus limit', weekly_sonnet: 'Weekly Sonnet limit' };

const limitWindows: [string, string][] = [['five_hour', 'session'], ['seven_day', 'weekly_all'], ['seven_day_opus', 'weekly_opus'], ['seven_day_sonnet', 'weekly_sonnet']];

export function usageLimits(usage: CliEvent | null | undefined): CliEvent[] {
  const all = usage?.rate_limits;
  const ready = all?.limits ?? usage?.limits;
  if (Array.isArray(ready) && ready.length) return ready;
  const { warning = 75, critical = 90 } = all?.meter ?? {};
  return limitWindows.flatMap(([key, kind]) => {
    const used = all?.[key]?.utilization;
    return typeof used === 'number' ? [{ kind, percent: Math.round(used), resets_at: all[key].resets_at, severity: used >= critical ? 'critical' : used >= warning ? 'warning' : 'normal' }] : [];
  });
}

function countdown(time: number): string {
  const total = Math.max(0, Math.ceil((time - Date.now()) / 1000));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days) return `in ${days}d ${hours}h`;
  return `in ${hours ? `${hours}h ` : ''}${hours || minutes ? `${minutes}m ` : ''}${total % 60}s`;
}

setInterval(() => {
  for (const count of document.querySelectorAll<HTMLElement>('.limit-count')) count.textContent = countdown(Number(count.dataset.at));
}, 1000);

const level = (percent: number): string => (percent >= 100 ? 'full' : percent >= 80 ? 'high' : '');

function resetText(at: string): Child[] {
  const time = Date.parse(at);
  if (!Number.isFinite(time)) return [];
  const count = h('span', { class: 'limit-count' }, countdown(time));
  count.dataset.at = String(time);
  const day = new Date(time).toDateString() === new Date().toDateString() ? '' : `${new Date(time).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} `;
  return [`Resets ${day}at ${timeText(time)} · `, count];
}

function drawAccount(): Child[] {
  const account = info.account ?? {};
  const usage = info.usage;
  const limits = usageLimits(usage);
  const extra = usage?.rate_limits?.extra_usage;
  const money = (value: number): string => moneyText(value, extra?.decimal_places ?? 2, extra?.currency);
  const spent = Number(extra?.used_credits) || 0;
  const most = Number(extra?.monthly_limit) || 0;
  const share = Math.max(0, Math.min(100, Math.round(typeof extra?.utilization === 'number' ? extra.utilization : most ? (spent / most) * 100 : 0)));
  const bar = (percent: number): HTMLElement => {
    const fill = h('i');
    fill.style.width = `${percent}%`;
    return h('div', { class: 'limit-track', role: 'img', label: `${percent}% used` }, fill);
  };
  return [
    h('div', { class: 'dialog-account' }, h('strong', {}, String(account.email ?? 'Not signed in')), h('span', {}, [account.subscriptionType, account.organization].filter(Boolean).join(' · '))),
    h(
      'div',
      { class: 'dialog-section' },
      !info.alive() ? note('Start a session to see usage.', 'quiet') : !usage ? note('Loading…', 'quiet') : usage.error ? note(`Could not load usage. ${usage.error}`, 'bad') : usage.rate_limits_available === false ? note('Usage limits are not available for this account.', 'quiet') : null,
      ...limits.map((limit) => {
        const percent = Math.max(0, Math.min(100, Number(limit.percent) || 0));
        return h(
          'div',
          { class: `limit-usage ${level(percent)}` },
          h('div', { class: 'limit-head' }, h('span', {}, limitNames[limit.kind] ?? String(limit.kind).replace(/_/g, ' ')), h('span', { class: 'limit-percent' }, `${percent}%`)),
          h('div', { class: 'dialog-detail' }, ...resetText(String(limit.resets_at))),
          bar(percent),
        );
      }),
      extra && (extra.shows_credits || extra.is_enabled)
        ? h(
            'div',
            { class: `limit-usage ${level(share)}` },
            h('div', { class: 'limit-head' }, h('span', {}, 'Usage credits'), extra.is_enabled && most > 0 && h('span', { class: 'limit-percent' }, `${share}%`)),
            extra.disabled_reason === 'out_of_credits' ? h('div', { class: 'dialog-warn credits' }, icon('warning', 16), 'You’re out of usage credits') : h('div', { class: 'dialog-detail' }, extra.is_enabled ? `${money(spent)}${most ? ` / ${money(most)}` : ''} spent` : 'Off'),
            extra.is_enabled && most > 0 && bar(share),
          )
        : null,
      link('Manage usage on claude.ai', () => https('https://claude.ai/settings/usage')),
    ),
    usage?.behaviors ? contributing(usage.behaviors) : null,
  ];
}

function moreShares(rest: number): HTMLElement {
  const more = button('', () => {
    allShares = !allShares;
    redraw();
  }, `usage-more${allShares ? ' on' : ''}`);
  more.append(allShares ? 'Show fewer' : `Show ${rest} more`, icon('down', 11));
  more.ariaExpanded = String(allShares);
  more.dataset.key = 'shares';
  return more;
}

const moneyText = (value: number, places: number, currency?: string): string => {
  const amount = value / 10 ** places;
  try {
    return new Intl.NumberFormat([], { style: 'currency', currency, minimumFractionDigits: places, maximumFractionDigits: places }).format(amount);
  } catch {
    return `${amount.toFixed(places)} ${currency ?? ''}`.trim();
  }
};

const sharesShown = 5;
let allShares = false;

function contributing(behaviors: CliEvent): HTMLElement {
  const data = behaviors[period] as CliEvent | undefined;
  const choose = (value: 'day' | 'week', text: string): HTMLElement => {
    const el = button(text, () => {
      period = value;
      redraw();
    }, `segment${period === value ? ' on' : ''}`);
    el.setAttribute('aria-pressed', String(period === value));
    el.dataset.key = `period:${value}`;
    return el;
  };
  const recommendations = (data?.recommendations ?? []) as CliEvent[];
  const fix = data?.fix;
  const kinds: [string, string, string][] = [['skills', 'Skill', '/'], ['mcp_servers', 'MCP', ''], ['plugins', 'Plugin', ''], ['agents', 'Agent', '']];
  const shares = kinds
    .flatMap(([field, kind, prefix]) => ((data?.[field] ?? []) as CliEvent[]).map((item) => ({ name: `${prefix}${item.name}`, kind, pct: Number(item.pct) || 0 })))
    .sort((a, b) => b.pct - a.pct);
  const rest = shares.length - sharesShown;
  const line = (pct: number, ...text: Child[]): HTMLElement => h('div', { class: 'usage-line' }, h('span', { class: 'usage-pct' }, `${pct}%`), h('span', { class: 'dialog-text' }, ...text));
  return h(
    'div',
    { class: 'dialog-section' },
    h('h3', {}, 'What’s contributing to your limits usage?'),
    h('div', { class: 'dialog-sub' }, 'Approximate · sessions on this machine only'),
    h('div', { class: 'usage-period' }, h('div', { class: 'segments', role: 'group', label: 'Period' }, choose('day', 'Day'), choose('week', 'Week')), h('span', { class: 'dialog-detail' }, `${period === 'day' ? 'Last 24h' : 'Last 7d'} · shares overlap`)),
    ...recommendations.map((r) => line(Number(r.pct) || 0, h('span', {}, String(r.title)), r.detail ? h('span', { class: 'dialog-detail' }, String(r.detail)) : null)),
    recommendations.length ? null : note('Nothing to suggest yet.', 'quiet'),
    fix?.messages?.length
      ? h('div', { class: 'dialog-buttons usage-fix' }, button(`Fix ${fix.keys?.length ?? fix.messages.length} of ${recommendations.length}`, () => {
          info.draft((fix.messages as string[]).join('\n\n'));
          closeDialog(false);
        }))
      : null,
    shares.length ? h('div', { class: 'dialog-sub usage-shares' }, '% of usage') : null,
    ...shares.slice(0, allShares ? shares.length : sharesShown).map((s) => line(s.pct, h('span', {}, s.name, ' ', h('span', { class: 'dialog-detail' }, s.kind)))),
    rest > 0 ? moreShares(rest) : null,
  );
}

function drawStatus(): Child[] {
  const data = loaded('get_status');
  if (!data?.sections) return waiting('get_status');
  return (data.sections as CliEvent[]).map((part) => h('div', { class: 'dialog-section' }, h('h3', {}, String(part.title)), h('dl', { class: 'dialog-facts' }, ...((part.rows ?? []) as CliEvent[]).flatMap((r) => [h('dt', {}, String(r.label)), h('dd', {}, String(r.value))]))));
}

const first = (el: HTMLElement): HTMLElement => ((el.dataset.first = ''), el);

function drawSignOut(): Child[] {
  return [
    note('This signs Claude Code out on this computer, in every app that uses it, not only in Visual Studio. A terminal opens to finish.'),
    h(
      'div',
      { class: 'dialog-buttons' },
      button('Sign out', () => {
        post({ kind: 'openTerminal', account: 'logout' });
        closeDialog();
      }, 'dialog-button primary'),
      first(button('Cancel', () => closeDialog())),
    ),
  ];
}

export function openRemote(run: () => void): void {
  show({
    name: 'remote',
    title: 'Remote Control',
    draw: () => [
      note('Continue this session from claude.ai/code or the Claude mobile app. Claude keeps running on this computer.'),
      note('While Remote Control is connected, this session, with your messages, the replies and tool activity, is stored on Anthropic servers.'),
      note('This chat stops here and opens in a terminal, which shows the link. Close it there before you continue here.'),
      h(
        'div',
        { class: 'dialog-buttons' },
        button('Open in terminal', () => {
          closeDialog();
          run();
        }, 'dialog-button primary'),
        first(button('Cancel', () => closeDialog())),
      ),
    ],
  });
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
