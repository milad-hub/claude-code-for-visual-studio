import { closeDialog, note } from '../ui/dialog.ts';
import { h } from '../ui/dom.ts';
import { button, first, show } from './shared.ts';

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
