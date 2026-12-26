import { type CliEvent } from '../host.ts';
import { link, note, row, toggle } from '../ui/dialog.ts';
import { type Child, h } from '../ui/dom.ts';
import { button, https, info, loaded, redrawPanels, waiting } from './shared.ts';

function connectionText({ connected, installed }: CliEvent): string {
  if (connected) return 'Connected';
  return installed ? 'Installed' : 'Not installed';
}

const aboutDefault = [
  'When on, new sessions started here connect to Chrome, which uses more context.',
  'When off, a session connects when you use @browser.',
  'This does not change the setting other Claude Code apps use.',
].join(' ');

export function drawChrome(): Child[] {
  const data = loaded('get_chrome_dialog');
  if (!data) return waiting('get_chrome_dialog');
  const facts = h(
    'dl',
    { class: 'dialog-facts' },
    h('dt', {}, 'This session'),
    h('dd', { class: info.browser() ? 'good' : 'quiet' }, info.browser() ? 'Enabled' : 'Disabled'),
    h('dt', {}, 'Extension'),
    h('dd', { class: data.installed ? 'good' : 'quiet' }, connectionText(data)),
  );
  const urls = data.urls ?? {};
  return [
    !data.allowed || !data.subscriber ? note('Claude in Chrome needs a paid Claude plan.', 'warn') : null,
    facts,
    h(
      'div',
      { class: 'dialog-buttons column-buttons' },
      ...(data.installed
        ? [button('Manage permissions', () => https(urls.permissions)), button('Reconnect extension', () => https(urls.reconnect))]
        : [button('Install extension', () => https(urls.install))]),
    ),
    note('Site permissions are set in the Chrome extension. They control which sites Claude can browse, click, and type on.', 'quiet'),
    h(
      'div',
      { class: 'dialog-section' },
      row(
        'default',
        'Enabled by default',
        aboutDefault,
        toggle(
          'default-switch',
          info.browserDefault(),
          'Enabled by default',
          () => {
            info.browserDefault(!info.browserDefault());
            redrawPanels();
          },
          !data.allowed || !data.subscriber,
        ),
      ),
    ),
    link('Learn more about Claude in Chrome', () => https('https://code.claude.com/docs/en/chrome')),
  ];
}
