import { link, note, row } from '../ui/dialog.ts';
import { type Child, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { https, loaded, waiting } from './shared.ts';

export function drawSandbox(): Child[] {
  const data = loaded('get_sandbox_dialog');
  if (!data) return waiting('get_sandbox_dialog');
  if (!data.supported)
    return [
      note(
        h(
          'span',
          { class: 'dialog-side' },
          icon('warning', 16),
          data.unsupported_reason === 'platform'
            ? 'Sandboxing is not available on this platform.'
            : `Sandboxing is not available here (${data.unsupported_reason}).`,
        ),
        'box',
      ),
    ];
  return [
    row(
      'enabled',
      'Sandbox',
      data.locked ? 'Set by your organization' : 'Runs commands with file and network limits',
      h('span', { class: 'dialog-state' }, data.enabled ? 'On' : 'Off'),
    ),
    data.mode ? row('mode', 'Mode', String(data.mode)) : null,
    link('Learn more about sandboxing', () => https('https://code.claude.com/docs/en/sandboxing')),
  ];
}
