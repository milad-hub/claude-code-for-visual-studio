import { closeDialog, dialogName, type Dialog, link, matches, note, redrawDialog, row, section, showDialog, toggle } from './dialog.ts';
import { h, timeText, type Child } from './dom.ts';
import { post, type CliEvent, type Command, type Saved } from './host.ts';
import { icon } from './icons.ts';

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

export function onPlugins(items: CliEvent[]): void {
  plugins = items;
  pluginError = '';
  busyPlugins.clear();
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

const forms: Record<string, Panel | null> = { 'mcp-add': 'mcp', 'rule-add': 'permissions', 'hook-add': 'hooks', 'style-add': null };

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
  if (change === 'addStyle' && !error && name) info.styled(name);
  if (!at) return false;
  if (mine && !error) {
    const back = forms[at!];
    if (!back) return closeDialog(), true;
    openPanel(back);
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

const scopes: Record<string, string> = { user: 'User', project: 'Project', local: 'Local', claudeai: 'claude.ai', 'claude.ai': 'claude.ai', plugin: 'Plugin', dynamic: 'Dynamic', enterprise: 'Managed', managed: 'Managed' };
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
      facts ? h('div', { class: 'dialog-detail' }, facts) : null,
      h('div', { class: 'dialog-buttons' }, server.status === 'needs-auth' ? button('Sign in', login, 'dialog-button primary', false, `sign-in:${name}`) : null, off ? null : button('Reconnect', act('mcpReconnect'), 'dialog-button', busy, `reconnect:${name}`), button(off ? 'Enable in this project' : 'Disable in this project', act('mcpToggle', off), 'dialog-button', busy, `switch:${name}`), own ? button(confirming === name ? 'Remove for good?' : 'Remove', remove, `dialog-button${confirming === name ? ' danger' : ''}`, busy, `remove:${name}`) : null),
    ),
  );
}

function drawMcp(query: string): Child[] {
  const data = loaded('mcp_status');
  if (!data?.mcpServers) return waiting('mcp_status');
  const servers = (data.mcpServers as CliEvent[]).filter((s) => !removedServers.has(String(s.name)) && matches(query, s.name));
  const groups = new Map<string, CliEvent[]>(['User', 'Project', 'Local', 'claude.ai', 'Plugin', 'Managed', 'Dynamic'].map((title) => [title, []]));
  for (const server of servers) {
    const title = server.source === 'plugin' ? 'Plugin' : (scopes[server.scope] ?? String(server.scope ?? 'Other'));
    groups.set(title, [...(groups.get(title) ?? []), server]);
  }
  const error = replies.get('mcp_error')?.text;
  return [
    error ? note(error, 'bad') : null,
    ...[...groups].filter(([, list]) => list.length).map(([title, list]) => section(`${title} (${list.length})`, ...list.map(serverRow))),
    servers.length ? null : note(query ? 'No servers match.' : 'No MCP servers yet.', 'quiet'),
    data.connectorsPending ? note('Loading claude.ai connectors…', 'quiet') : null,
    link('Learn more about MCP', () => https('https://code.claude.com/docs/en/mcp')),
  ];
}

const shortVersion = (version: unknown): string => (typeof version !== 'string' || !version ? '' : /^[0-9a-f]{12,}$/.test(version) ? `version ${version.slice(0, 7)}` : `v${version}`);

function drawPlugins(query: string): Child[] {
  if (!plugins) return [note(pluginError ? `Could not load plugins. ${pluginError}` : 'Loading…', pluginError ? 'bad' : 'quiet')];
  const list = plugins.filter((p) => matches(query, p.id));
  const rows = list.map((plugin) => {
    const id = String(plugin.id);
    const [name, market] = id.split('@');
    const detail = [market ? `from ${market}` : '', shortVersion(plugin.version), scopes[plugin.scope] ?? plugin.scope].filter(Boolean).join(' · ');
    const flip = (): void => {
      busyPlugins.add(id);
      post({ kind: 'setPlugin', id, scope: String(plugin.scope), on: !plugin.enabled });
      redraw();
    };
    const notes = (Array.isArray(plugin.notes) ? plugin.notes : []).map((n: unknown) => h('span', { class: 'dialog-warn' }, String(n)));
    return row(`plugin:${id}`, name, h('span', { class: 'stack' }, detail, ...notes), toggle(`switch:${id}`, !!plugin.enabled, `${name} ${plugin.enabled ? 'on' : 'off'}`, flip, busyPlugins.size > 0));
  });
  return [
    section(`Installed (${list.length})`, ...rows),
    list.length ? null : note(query ? 'No plugins match.' : 'No plugins installed.', 'quiet'),
    note('Turning a plugin on or off changes your Claude Code settings for every session.', 'quiet'),
    link('Learn more about plugins', () => https('https://code.claude.com/docs/en/plugins')),
  ];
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
    h('div', { class: 'dialog-section' }, row('default', 'Enabled by default', 'When on, new Parley sessions connect to Chrome, which uses more context. When off, a session connects when you use @browser. This does not change the setting in Claude Code itself.', toggle('default-switch', info.browserDefault(), 'Enabled by default', () => {
      info.browserDefault(!info.browserDefault());
      redraw();
    }, !data.allowed || !data.subscriber))),
    link('Learn more about Claude in Chrome', () => https('https://code.claude.com/docs/en/chrome')),
  ];
}

const limitNames: Record<string, string> = { session: '5-hour limit', weekly_all: 'Weekly limit', weekly_opus: 'Weekly Opus limit', weekly_sonnet: 'Weekly Sonnet limit' };

function resetText(at: string): string {
  const time = Date.parse(at);
  if (!Number.isFinite(time)) return '';
  const left = Math.max(0, time - Date.now());
  const hours = Math.floor(left / 3_600_000);
  const until = hours >= 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h` : `${hours}h ${Math.floor((left % 3_600_000) / 60_000)}m`;
  const day = new Date(time).toDateString() === new Date().toDateString() ? '' : `${new Date(time).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} `;
  return `Resets ${day}at ${timeText(time)} · in ${until}`;
}

function drawAccount(): Child[] {
  const account = info.account ?? {};
  const usage = info.usage;
  const limits = (usage?.rate_limits?.limits ?? usage?.limits ?? []) as CliEvent[];
  const extra = usage?.rate_limits?.extra_usage;
  const money = (value: number): string => `${(value / 10 ** (extra?.decimal_places ?? 2)).toFixed(extra?.decimal_places ?? 2)} ${extra?.currency ?? ''}`.trim();
  return [
    h('div', { class: 'dialog-account' }, h('strong', {}, String(account.email ?? 'Not signed in')), account.subscriptionType ? h('span', {}, String(account.subscriptionType)) : null),
    h(
      'div',
      { class: 'dialog-section' },
      !info.alive() ? note('Start a session to see usage.', 'quiet') : !usage ? note('Loading…', 'quiet') : usage.error ? note(`Could not load usage. ${usage.error}`, 'bad') : usage.rate_limits_available === false ? note('Usage limits are not available for this account.', 'quiet') : null,
      ...limits.map((limit) => {
        const percent = Math.max(0, Math.min(100, Number(limit.percent) || 0));
        const fill = h('i');
        fill.style.width = `${percent}%`;
        return h(
          'div',
          { class: `limit-usage ${limit.severity ?? ''}` },
          h('div', { class: 'limit-head' }, h('span', {}, limitNames[limit.kind] ?? String(limit.kind).replace(/_/g, ' ')), h('span', { class: 'limit-percent' }, `${percent}%`)),
          h('div', { class: 'dialog-detail' }, resetText(String(limit.resets_at))),
          h('div', { class: 'limit-track', role: 'img', label: `${percent}% used` }, fill),
        );
      }),
      extra?.shows_credits
        ? h(
            'div',
            { class: 'limit-usage' },
            h('div', { class: 'limit-head' }, h('span', {}, 'Usage credits')),
            extra.disabled_reason === 'out_of_credits' ? h('div', { class: 'dialog-warn credits' }, icon('warning', 16), 'You’re out of usage credits') : h('div', { class: 'dialog-detail' }, extra.is_enabled ? `${money(extra.used_credits ?? 0)} of ${money(extra.monthly_limit ?? 0)} used` : 'Off'),
          )
        : null,
      link('Manage usage on claude.ai', () => https('https://claude.ai/settings/usage')),
    ),
    usage?.behaviors ? contributing(usage.behaviors) : null,
  ];
}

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
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 8);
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
    ...shares.map((s) => line(s.pct, h('span', {}, s.name, ' ', h('span', { class: 'dialog-detail' }, s.kind)))),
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
    note('This signs Claude Code out on this computer, in every app that uses it, not only in Parley. A terminal opens to finish.'),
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

type Panel = 'mcp' | 'plugins' | 'skills' | 'hooks' | 'instructions' | 'memory' | 'permissions' | 'sandbox' | 'chrome' | 'account' | 'status' | 'signout';

export function openPanel(panel: Panel): void {
  switch (panel) {
    case 'mcp':
      ask('mcp_status');
      return show({ name: panel, title: 'MCP servers', action: headButton('Add server', openServerForm), filter: 'Filter servers…', draw: drawMcp });
    case 'plugins':
      if (!busyPlugins.size) plugins = null;
      post({ kind: 'plugins' });
      return show({ name: panel, title: 'Plugins', filter: 'Search plugins…', draw: drawPlugins });
    case 'skills':
      ask('get_skills_dialog');
      return show({ name: panel, title: 'Slash commands', filter: 'Filter commands…', draw: drawSkills });
    case 'hooks':
      ask('get_hooks_listing');
      return show({ name: panel, title: 'Hooks', action: headButton('Add hook', () => openHookForm()), draw: drawHooks });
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
      if (info.alive()) post({ kind: 'usage' });
      return show({ name: panel, title: 'Account and usage', draw: drawAccount });
    case 'status':
      ask('get_status');
      return show({ name: panel, title: 'Status', draw: drawStatus });
    case 'signout':
      return show({ name: panel, title: 'Sign out?', draw: drawSignOut });
  }
}
