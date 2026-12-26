import { type CliEvent, type PluginAction, post } from '../host.ts';
import { dialogName, link, matches, note, row, section, toggle } from '../ui/dialog.ts';
import { type Child, h } from '../ui/dom.ts';
import { button, dialogState, doneTexts, field, first, formButtons, https, labelled, redrawPanels, save, scopes, select, show } from './shared.ts';

export const busyPlugins = new Set<string>();
let plugins: CliEvent[] | null = null;
let markets: CliEvent[] = [];
let found: { query: string; total: number; items: CliEvent[] } | null = null;
let searched: string | null = null;
let searchTimer = 0;
let pluginTab: 'plugins' | 'builtin' | 'markets' = 'plugins';
let opened = '';
let pluginError = '';

export function onPlugins(items: CliEvent[], sources: CliEvent[]): void {
  plugins = items;
  markets = sources;
  pluginError = '';
  redrawPanels();
}

export function onPluginError(text: string): boolean {
  busyPlugins.clear();
  if (plugins) return false;
  pluginError = text;
  return true;
}

export function refreshPlugins(reload: boolean): void {
  opened = '';
  searched = null;
  if (reload) post({ kind: 'plugins' });
}

function shortVersion(version: unknown): string {
  if (typeof version !== 'string' || !version) return '';
  return /^[0-9a-f]{12,}$/.test(version) ? `version ${version.slice(0, 7)}` : `v${version}`;
}

const isBuiltIn = (plugin: CliEvent): boolean => String(plugin.id).endsWith('@builtin');
const pluginName = (id: string): string => id.split('@')[0]!;

export function showPlugins(): void {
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
      if (pluginTab === 'markets') return drawMarkets(source);
      return pluginTab === 'builtin' ? drawBuiltIn() : drawPlugins(query);
    },
  });
}

const arrows: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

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
      const el = h(
        'button',
        { class: 'dialog-tab', role: 'tab', click: () => pick(id) },
        text,
        plugins ? h('span', { class: 'dialog-count' }, String(count)) : null,
      );
      el.setAttribute('aria-selected', String(id === pluginTab));
      el.tabIndex = id === pluginTab ? 0 : -1;
      el.addEventListener('keydown', (event) => {
        const step = arrows[event.key];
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
    opened = dialogState.confirming = dialogState.problem = dialogState.message = '';
    redrawPanels();
  }
}

function changePlugin(action: PluginAction, name: string, scope: string, done: string): void {
  if (busyPlugins.size) return;
  busyPlugins.add(name);
  dialogState.confirming = '';
  doneTexts.set(save({ kind: 'pluginChange', action, name, scope }), done);
  redrawPanels();
}

function sure(key: string, text: string, question: string, run: () => void): HTMLElement {
  const asked = dialogState.confirming === key;
  return button(asked ? question : text, () => {
    if (asked) return run();
    dialogState.confirming = key;
    redrawPanels();
  }, `dialog-button${asked ? ' danger' : ''}`, busyPlugins.size > 0, key);
}

function flipPlugin(plugin: CliEvent, id: string, scope: string): void {
  if (scope === 'project' && plugin.enabled) {
    opened = id;
    dialogState.confirming = `off:${id}`;
    return redrawPanels();
  }
  changePlugin(plugin.enabled ? 'disable' : 'enable', id, !plugin.enabled && plugin.projectEnabled ? 'local' : scope, '');
}

function aboutPlugin(plugin: CliEvent, id: string, builtIn: boolean): string {
  if (busyPlugins.has(id)) return 'Working…';
  if (builtIn) return String(plugin.summary ?? '');
  const market = id.split('@')[1];
  const scope = String(plugin.scope);
  return [market ? `from ${market}` : '', shortVersion(plugin.version), scopes[scope] ?? scope].filter(Boolean).join(' · ');
}

function moreButton(id: string, name: string): HTMLElement {
  const expanded = opened === id;
  const more = h('button', { class: 'ghost dialog-dots', label: `More actions for ${name}`, click: () => {
    opened = expanded ? '' : id;
    dialogState.confirming = '';
    redrawPanels();
  } }, '…');
  more.dataset.key = `more:${id}`;
  more.setAttribute('aria-expanded', String(expanded));
  return more;
}

function pluginRow(plugin: CliEvent, builtIn = false): HTMLElement {
  const id = String(plugin.id);
  const name = String((builtIn && plugin.displayName) || pluginName(id));
  const scope = String(plugin.scope);
  const own = scope in { user: 1, project: 1, local: 1 };
  const notes = (Array.isArray(plugin.notes) ? plugin.notes : []).map((text: unknown) => h('span', { class: 'dialog-warn' }, String(text)));
  const hasMore = own && (!builtIn || plugin.hasUserConfig);
  const label = `${name} ${plugin.enabled ? 'on' : 'off'}`;
  const flip = toggle(`switch:${id}`, !!plugin.enabled, label, () => flipPlugin(plugin, id, scope), busyPlugins.size > 0 || !own);
  const head = row(
    `plugin:${id}`,
    name,
    h('span', { class: 'stack' }, aboutPlugin(plugin, id, builtIn), ...notes),
    h('span', { class: 'dialog-side' }, flip, hasMore ? moreButton(id, name) : null),
  );
  if (opened !== id) return head;
  const details = dialogState.confirming === `off:${id}` ? switchOff(id, name) : pluginActions(plugin, id, name, builtIn);
  return h('div', { class: 'dialog-group' }, head, h('div', { class: 'dialog-more' }, ...details));
}

function switchOff(id: string, name: string): Child[] {
  const busy = busyPlugins.size > 0;
  const off = (scope: string, who: string) => (): void => changePlugin('disable', id, scope, `${name} is off for ${who} in this project.`);
  return [
    h('div', { class: 'dialog-detail' }, 'This project’s shared settings turn this plugin on.'),
    h(
      'div',
      { class: 'dialog-buttons' },
      button('Disable for me', off('local', 'you'), 'dialog-button', busy, `off-me:${id}`),
      button('Disable for everyone', off('project', 'everyone'), 'dialog-button', busy, `off-all:${id}`),
    ),
  ];
}

function pluginActions(plugin: CliEvent, id: string, name: string, builtIn: boolean): Child[] {
  const busy = busyPlugins.size > 0;
  const scope = String(plugin.scope);
  const update = (): void => changePlugin('update', id, scope, `${name} is up to date.`);
  const uninstall = (): void => changePlugin('uninstall', id, scope, `${name} is uninstalled.`);
  const question = scope === 'project' ? 'Uninstall for everyone?' : 'Uninstall for good?';
  const configure = (): void => post({ kind: 'pluginOptions', name: id });
  return [
    h(
      'div',
      { class: 'dialog-buttons' },
      builtIn ? null : button('Update', update, 'dialog-button', busy, `update:${id}`),
      plugin.hasUserConfig ? button('Configure options', configure, 'dialog-button', busy, `options:${id}`) : null,
      builtIn ? null : sure(`uninstall:${id}`, 'Uninstall', question, uninstall),
    ),
  ];
}

export function onPluginResults(query: string, total: number, items: CliEvent[]): void {
  if (query !== searched) return;
  found = { query, total, items };
  if (dialogName() === 'plugins') redrawPanels();
}

function drawPlugins(query: string): Child[] {
  if (searched !== query) {
    searched = query;
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => post({ kind: 'pluginSearch', query }), query ? 250 : 0);
  }
  const all = plugins!.filter((p) => !isBuiltIn(p));
  const list = all.filter((p) => matches(query, p.id));
  const none = query ? null : note('No plugins installed.', 'quiet');
  return [
    list.length ? section('Installed', ...list.map((p) => pluginRow(p))) : none,
    section('Available', ...drawAvailable(query, new Set(all.map((p) => p.id)))),
    link('Learn more about plugins', () => https('https://code.claude.com/docs/en/plugins')),
  ];
}

function drawAvailable(query: string, installed: Set<string>): Child[] {
  const available = (found?.items ?? []).filter((p) => !installed.has(p.pluginId)).map(availableRow);
  if (found?.query !== query) return [note(found ? 'Searching…' : 'Loading…', 'quiet'), ...available];
  const none = query ? 'No other plugins match.' : 'No plugins to show. Add a marketplace first.';
  return [
    ...available,
    available.length ? null : note(none, 'quiet'),
    found.total > found.items.length ? note(`Showing ${found.items.length} of ${found.total}. Search to narrow the list.`, 'quiet') : null,
  ];
}

function availableRow(plugin: CliEvent): HTMLElement {
  const id = String(plugin.pluginId);
  const name = String(plugin.name);
  const busy = busyPlugins.size > 0;
  const expanded = opened === id;
  const installs = Number(plugin.installCount) || 0;
  const meta = [`from ${plugin.marketplaceName}`, installs ? `${installs.toLocaleString()} installs` : ''].filter(Boolean).join(' · ');
  const head = row(
    `available:${id}`,
    name,
    h('span', { class: 'stack' }, h('span', { class: 'clamp' }, String(plugin.description ?? '')), h('span', { class: 'dialog-meta' }, meta)),
    button(
      busyPlugins.has(id) ? 'Installing…' : 'Install',
      () => {
        opened = expanded ? '' : id;
        redrawPanels();
      },
      'dialog-button',
      busy,
      `install:${id}`,
    ),
  );
  if (!expanded) return head;
  const into = (scope: string, text: string): HTMLElement =>
    button(text, () => changePlugin('install', id, scope, `${name} is installed.`), 'dialog-button', busy, `into-${scope}:${id}`);
  return h(
    'div',
    { class: 'dialog-group' },
    head,
    h(
      'div',
      { class: 'dialog-more' },
      h('div', { class: 'dialog-detail' }, 'Plugins can run code on this computer. Only install ones you trust. Install for:'),
      h(
        'div',
        { class: 'dialog-buttons' },
        into('user', 'All your projects'),
        into('project', 'This project, shared'),
        into('local', 'This project, only you'),
      ),
    ),
  );
}

function drawBuiltIn(): Child[] {
  const list = plugins!.filter(isBuiltIn);
  return [
    section('Built-in', ...list.map((p) => pluginRow(p, true))),
    list.length ? null : note('No built-in plugins.', 'quiet'),
    note('These come with Claude Code. A change applies to every session.', 'quiet'),
  ];
}

function addMarket(source: HTMLInputElement | HTMLTextAreaElement): void {
  const value = source.value.trim();
  if (value) changePlugin('addMarket', value, '', 'The marketplace is added.');
}

function drawMarkets(source: HTMLInputElement | HTMLTextAreaElement): Child[] {
  const busy = busyPlugins.size > 0;
  if (dialogState.message === 'The marketplace is added.') source.value = '';
  return [
    h(
      'div',
      { class: 'dialog-market' },
      source,
      button(busy && busyPlugins.has(source.value.trim()) ? 'Adding…' : 'Add', () => addMarket(source), 'dialog-button primary', busy, 'add-market'),
    ),
    ...markets.map((market) => {
      const name = String(market.name);
      const key = `market:${name}`;
      const from = plugins!.filter((p) => String(p.id).endsWith(`@${name}`)).map((p) => pluginName(String(p.id)));
      return h(
        'div',
        { class: 'dialog-group' },
        row(
          name,
          name,
          busyPlugins.has(name) ? 'Working…' : String(market.repo ?? market.url ?? market.path ?? market.source ?? ''),
          h(
            'span',
            { class: 'dialog-side' },
            button('Update', () => changePlugin('refreshMarket', name, '', `${name} is updated.`), 'dialog-button', busy, `refresh:${name}`),
            sure(key, 'Remove', 'Remove for good?', () => changePlugin('removeMarket', name, '', `${name} is removed.`)),
          ),
        ),
        dialogState.confirming === key && from.length ? note(`This can also uninstall: ${from.join(', ')}.`, 'warn') : null,
      );
    }),
    markets.length ? null : note('No marketplaces yet.', 'quiet'),
    note('Only add marketplaces you trust. Their plugins can run code on this computer.', 'quiet'),
  ];
}

const choiceNames: Record<string, string> = { true: 'On', false: 'Off' };

export function openOptionsForm(name: string, options: CliEvent): void {
  if (dialogName() !== 'plugins') return;
  const schema = (options.schema ?? {}) as Record<string, CliEvent>;
  const start = (options.inputs ?? {}) as Record<string, string>;
  const inputs = Object.entries(schema).map(([key, option]) => {
    const choices = (options.choices?.[key] ?? []) as string[];
    const value = String(start[key] ?? '');
    const text = String(option.title ?? key) + (option.required ? '' : ' (optional)');
    const missing: [string, string][] = choices.includes(value) ? [] : [[value, value || 'Not set']];
    const named = choices.map((choice): [string, string] => [choice, choiceNames[choice] ?? choice]);
    const kept = option.sensitive && options.configured?.includes(key);
    const el = choices.length
      ? select(`option:${key}`, text, value, [...missing, ...named])
      : field(`option:${key}`, kept ? '(unchanged)' : '');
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
    if (dialogState.request) return;
    const values = Object.fromEntries(inputs.filter((i) => i.el.value !== i.value).map((i) => [i.key, i.el.value]));
    if (!Object.keys(values).length) return showPlugins();
    dialogState.request = save({ kind: 'setPluginOptions', name, values });
    doneTexts.set(dialogState.request, 'The options are saved.');
    redrawPanels();
  };
  if (inputs[0]) first(inputs[0].el);
  show({
    name: 'plugin-options',
    title: `${options.displayName ?? pluginName(name)} options`,
    draw: () => [...inputs.map((i) => i.form), inputs.length ? null : note('This plugin has no options.', 'quiet'), formButtons('Save', send, showPlugins)],
  });
}
