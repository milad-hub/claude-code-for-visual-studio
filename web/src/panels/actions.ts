import { type OwnAction, post } from '../host.ts';
import { note, row } from '../ui/dialog.ts';
import { type Child, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { button, dialogState, field, first, formButtons, headButton, labelled, loaded, redrawPanels, replies, save, show, waiting } from './shared.ts';

const most = 5;
const where = 'Right-click code in the editor, then Claude Code.';

export function showActions(): void {
  replies.delete('own_actions');
  post({ kind: 'ownActions' });
  show({ name: 'actions', title: 'Right-click actions', action: headButton('Add action', () => current() && openAction()), draw: drawActions });
}

export function onOwnActions(items: OwnAction[]): void {
  replies.set('own_actions', { items });
  redrawPanels();
}

const current = (): OwnAction[] | undefined => loaded('own_actions')?.items as OwnAction[] | undefined;

function drawActions(): Child[] {
  const actions = current();
  if (!actions) return dialogState.problem ? [] : waiting('own_actions');
  return [
    note(actions.length ? where : `No actions of your own yet. They send your text with the selected code. ${where}`, 'quiet'),
    ...actions.map(({ name, prompt }, i) => row(`action:${i}`, name, h('span', { class: 'clamp' }, prompt), icon('right', 14), () => openAction(i))),
  ];
}

function openAction(index?: number): void {
  const actions = current() ?? [];
  if (index === undefined && actions.length >= most) {
    dialogState.problem = `There is room for ${most} actions. Change or remove one.`;
    return redrawPanels();
  }
  const at = index ?? actions.length;
  const name = field('name', 'Find slow parts');
  const prompt = field('prompt', 'Find slow parts in this code and explain how to make them faster:', 6);
  name.value = actions[at]?.name ?? '';
  prompt.value = actions[at]?.prompt ?? '';
  const store = (items: OwnAction[]): void => {
    if (!dialogState.request) dialogState.request = save({ kind: 'saveOwnActions', items });
    redrawPanels();
  };
  const send = (): void => store(actions.toSpliced(at, 1, { name: name.value.trim(), prompt: prompt.value.trim() }));
  const remove = (): HTMLElement => {
    const sure = dialogState.confirming === 'action';
    const run = (): void => {
      if (sure) return store(actions.toSpliced(at, 1));
      dialogState.confirming = 'action';
      redrawPanels();
    };
    return button(sure ? 'Remove for good?' : 'Remove', run, `dialog-button${sure ? ' danger' : ''}`, dialogState.request > 0, 'remove');
  };
  const form = [
    labelled('Name', name, 'Shown in the right-click menu.'),
    labelled('Prompt', prompt, 'Claude gets this text, then a link to the selected lines, or to the whole file.'),
  ];
  first(name);
  show({
    name: 'action-add',
    title: actions[at] ? 'Edit action' : 'Add action',
    draw: () => [...form, h('div', { class: 'dialog-form-row' }, formButtons('Save', send, showActions), actions[at] ? remove() : null)],
  });
}
