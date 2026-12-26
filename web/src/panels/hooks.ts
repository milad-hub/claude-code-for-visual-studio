import { type CliEvent } from '../host.ts';
import { link, note, row, section } from '../ui/dialog.ts';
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
  places,
  redrawPanels,
  save,
  select,
  show,
  waiting,
} from './shared.ts';

const kinds: Record<string, [string, string, string]> = {
  command: ['Command', 'command', 'npm run lint'],
  http: ['URL', 'url', 'https://example.com/hook'],
  prompt: ['Prompt', 'prompt', 'Block any command that reads .env files'],
  agent: ['Agent prompt', 'prompt', 'Check that all tests pass. $ARGUMENTS'],
};

const promptEvents = new Set([
  'PermissionDenied',
  'PermissionRequest',
  'PostToolBatch',
  'PostToolUse',
  'PostToolUseFailure',
  'PreToolUse',
  'Stop',
  'SubagentStop',
  'TaskCompleted',
  'TaskCreated',
  'TeammateIdle',
  'UserPromptExpansion',
  'UserPromptSubmit',
]);

function typesFor(event: string): string[] {
  if (event === 'Setup' || event === 'SessionStart') return ['command'];
  return promptEvents.has(event) ? ['command', 'http', 'prompt'] : ['command', 'http'];
}

const canEdit = (hook: CliEvent): boolean => !!hook.editable?.config && places.some(([id]) => id === hook.source);
const hookSource = (hook: CliEvent): string => String(hook.sourceLabel ?? hook.source ?? '').split(' (')[0]!.replace(/ settings$/, '');

function openHook(hook: CliEvent): void {
  if (canEdit(hook) && kinds[hook.editable.config.type]) return openHookForm(hook);
  const fact = (label: string, value: unknown): Child[] => (value ? [h('dt', {}, label), h('dd', {}, String(value))] : []);
  show({
    name: 'hook',
    title: `${hook.event} hook`,
    draw: () => [
      h(
        'dl',
        { class: 'dialog-facts' },
        ...fact('Matcher', hook.matcher),
        ...fact('Source', hookSource(hook)),
        ...fact('Plugin', hook.pluginName),
        ...fact('Type', hook.type),
        ...fact('Timeout', hook.timeout && `${hook.timeout} seconds`),
      ),
      h('pre', { class: 'dialog-code' }, String(hook.commandText ?? hook.displayText ?? '')),
      canEdit(hook)
        ? null
        : note(hook.source === 'pluginHook' ? 'This hook comes from a plugin. Turn the plugin off to stop it.' : 'This hook cannot be changed here.', 'quiet'),
      h('div', { class: 'dialog-buttons dialog-form-end' }, canEdit(hook) ? removeHook(hook) : null, button('Back', showHooks)),
    ],
  });
}

function removeHook(hook: CliEvent): HTMLElement {
  const sure = dialogState.confirming === 'hook';
  const run = (): void => {
    if (dialogState.request) return;
    if (sure)
      dialogState.request = save({
        kind: 'removeHook',
        source: String(hook.source),
        event: String(hook.event),
        matcher: String(hook.editable.matcher ?? ''),
        hook: hook.editable.config,
      });
    dialogState.confirming = sure ? '' : 'hook';
    redrawPanels();
  };
  return button(sure ? 'Remove for good?' : 'Remove', run, `dialog-button${sure ? ' danger' : ''}`, dialogState.request > 0, 'remove');
}

function hookEvents(): { name: string; summary: string; matches: boolean }[] {
  const data = loaded('get_hooks_listing');
  const events = (data?.eventCatalog ?? data?.events ?? []) as CliEvent[];
  return events.map((e) => ({ name: String(e.name), summary: String(e.summary ?? ''), matches: e.supportsMatcher !== false }));
}

function openHookForm(hook?: CliEvent): void {
  const config = (hook?.editable.config ?? { type: 'command' }) as CliEvent;
  const oldMatcher = String(hook?.editable.matcher ?? '');
  const catalog = hookEvents();
  const event = select('event', 'Event', String(hook?.event ?? 'PreToolUse'), catalog.map((e) => [e.name, e.name]), () => describe());
  event.disabled = !!hook;
  const summary = h('span', { class: 'dialog-detail' });
  const matcher = field('matcher', 'Edit|Write');
  matcher.value = oldMatcher;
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
    if (dialogState.request) return;
    const [text, limit] = [value.value.trim(), timeout.value.trim()];
    if (!text || (limit && !(Number(limit) > 0))) {
      dialogState.problem = text ? 'The timeout is a number of seconds.' : 'Write what the hook runs.';
      return redrawPanels();
    }
    const { timeout: _, ...rest } = config;
    const kept = type.value === config.type ? rest : {};
    const next = { ...kept, type: type.value, [kinds[type.value]![1]]: text, ...(limit && { timeout: Number(limit) }) };
    const wanted = { source: source.value, event: event.value, matcher: matcherField.hidden ? '' : matcher.value, hook: next };
    dialogState.request = save({ kind: 'saveHook', ...wanted, ...(hook && { oldMatcher, oldHook: config }) });
    redrawPanels();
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
    draw: () => [...form, h('div', { class: 'dialog-form-row' }, formButtons(hook ? 'Save' : 'Add hook', send, showHooks), hook ? removeHook(hook) : null)],
  });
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
          .map((hook, i) =>
            row(
              `hook:${event.name}:${i}`,
              h('code', { class: 'clamp' }, String(hook.displayText ?? '')),
              [hookSource(hook), hook.matcher ? `Matcher: ${hook.matcher}` : ''].filter(Boolean).join(' · '),
              icon('right', 14),
              () => openHook(hook),
            ),
          ),
      ),
    ),
    events.length ? null : note('No hooks yet.', 'quiet'),
    link('Learn more about hooks', () => https('https://code.claude.com/docs/en/hooks')),
  ];
}

export function showHooks(): void {
  ask('get_hooks_listing');
  show({ name: 'hooks', title: 'Hooks', action: headButton('Add hook', () => loaded('get_hooks_listing') && openHookForm()), draw: drawHooks });
}
