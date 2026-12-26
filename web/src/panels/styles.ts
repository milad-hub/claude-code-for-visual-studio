import { post } from '../host.ts';
import { closeDialog, note, row, toggle } from '../ui/dialog.ts';
import { h } from '../ui/dom.ts';
import { button, dialogState, field, first, formButtons, info, labelled, redrawPanels, save, select, show } from './shared.ts';

export function openStyleForm(): void {
  const name = field('name', 'Diagrams first');
  const description = field('description', 'Lead every explanation with a diagram');
  const instructions = field('instructions', 'When explaining code, start with a diagram, then explain in prose.', 7);
  let keep = true;
  const project = select('source', 'Save in', 'user', [['user', 'All your projects'], ['project', 'This project, shared']]);
  const send = (): void => {
    if (dialogState.request) return;
    if (!name.value.trim() || !instructions.value.trim()) {
      dialogState.problem = name.value.trim() ? 'Write the instructions for the style.' : 'Give the style a name.';
      return redrawPanels();
    }
    dialogState.request = save({
      kind: 'addStyle',
      name: name.value.trim(),
      description: description.value,
      instructions: instructions.value,
      keepCoding: keep,
      project: project.value === 'project',
    });
    redrawPanels();
  };
  const form = [labelled('Name', name), labelled('Description (optional)', description), labelled('Instructions', instructions)];
  first(name);
  show({
    name: 'style-add',
    title: 'Build a custom style',
    draw: () => [
      ...form,
      row(
        'keep',
        'Keep coding instructions',
        'Claude keeps its normal way of working on code. Turn off for work that is not coding.',
        toggle('keep-switch', keep, 'Keep coding instructions', () => {
          keep = !keep;
          redrawPanels();
        }),
      ),
      labelled('Save in', project),
      note('The style is chosen for this project when you save. The session restarts to load it and keeps the conversation.', 'quiet'),
      h(
        'div',
        { class: 'dialog-form-row' },
        formButtons('Save and use', send, () => closeDialog()),
        info.stylesFolder() ? button('Open styles folder', () => post({ kind: 'openFolder', path: info.stylesFolder() })) : null,
      ),
    ],
  });
}
