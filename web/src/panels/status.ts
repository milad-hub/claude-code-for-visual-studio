import { type CliEvent } from '../host.ts';
import { type Child, h } from '../ui/dom.ts';
import { loaded, waiting } from './shared.ts';

export function drawStatus(): Child[] {
  const data = loaded('get_status');
  if (!data?.sections) return waiting('get_status');
  return (data.sections as CliEvent[]).map((part) =>
    h(
      'div',
      { class: 'dialog-section' },
      h('h3', {}, String(part.title)),
      h('dl', { class: 'dialog-facts' }, ...((part.rows ?? []) as CliEvent[]).flatMap((r) => [h('dt', {}, String(r.label)), h('dd', {}, String(r.value))])),
    ),
  );
}
