import { type CliEvent, post } from '../host.ts';
import { closeDialog, link, matches, note, row, section } from '../ui/dialog.ts';
import { type Child, h } from '../ui/dom.ts';
import {
  ask,
  button,
  dialogState,
  field,
  first,
  formButtons,
  headButton,
  labelled,
  loaded,
  places,
  redrawPanels,
  save,
  select,
  show,
  waiting,
} from './shared.ts';

function openRuleForm(behavior: 'allow' | 'ask' | 'deny'): void {
  const rule = field('rule', 'Bash(npm test *)');
  const source = select('source', 'Save in', 'localSettings', places);
  const send = (): void => {
    if (!rule.value.trim() || dialogState.request) return;
    dialogState.request = save({ kind: 'addRule', source: source.value, behavior, rule: rule.value });
    redrawPanels();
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
  show({ name: 'rule-add', title: `Add ${behavior} rule`, draw: () => [...form, formButtons('Add rule', send, showPermissions)] });
}

const sources: Record<string, string> = {
  userSettings: 'User',
  projectSettings: 'Project',
  localSettings: 'Local',
  policySettings: 'Managed',
  flagSettings: 'Session',
  cliArg: 'Command line',
  session: 'Session',
};

function drawPermissions(query: string): Child[] {
  const data = loaded('list_permission_rules');
  const rules = data?.state?.rules as CliEvent[] | undefined;
  if (!rules) return waiting('list_permission_rules');
  const shown = rules.filter((r) => matches(query, r.rule, r.description?.prefix, r.description?.emphasis));
  const groups = (['allow', 'ask', 'deny'] as const)
    .map((behavior) => [behavior, shown.filter((r) => r.behavior === behavior)] as const)
    .filter(([, list]) => list.length || !query);
  const titles = { allow: 'Allow', ask: 'Ask', deny: 'Deny' };
  return [
    ...groups.map(([behavior, list]) => {
      const children: Child[] = [];
      let from = '';
      for (const [i, rule] of list.entries()) {
        const source = sources[rule.source] ?? rule.source;
        if (source !== from) children.push(h('div', { class: 'dialog-sub' }, `From ${String(source).toLowerCase()} settings`));
        from = source;
        const description = rule.description
          ? h('span', {}, rule.description.prefix ?? '', rule.description.emphasis ? h('strong', {}, rule.description.emphasis) : null)
          : null;
        const editable = rule.editability === 'persistent' && places.some(([id]) => id === rule.source);
        const remove = button('Remove', () => {
          rules.splice(rules.indexOf(rule), 1);
          save({ kind: 'removeRule', source: String(rule.source), behavior, rule: String(rule.rule) });
          redrawPanels();
        }, 'dialog-button', false, `remove:${behavior}:${rule.source}:${rule.rule}`);
        remove.setAttribute('aria-label', `Remove ${behavior} rule ${rule.rule}`);
        children.push(row(`rule:${behavior}:${i}`, h('code', {}, String(rule.rule)), description, editable ? remove : null));
      }
      return section(
        h(
          'span',
          { class: 'dialog-heading' },
          `${titles[behavior]} (${list.length})`,
          headButton('Add rule', () => openRuleForm(behavior)),
        ),
        ...children,
      );
    }),
    shown.length ? null : note(query ? 'No rules match.' : 'No permission rules yet.', 'quiet'),
    link('Open user settings file', () => {
      post({ kind: 'openClaudeFile', which: 'settings' });
      closeDialog(false);
    }),
  ];
}

export function showPermissions(): void {
  ask('list_permission_rules');
  show({ name: 'permissions', title: 'Permission rules', filter: 'Filter rules…', draw: drawPermissions });
}
