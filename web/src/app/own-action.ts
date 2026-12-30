import { actionId } from '../chat/consult.ts';
import type { ConsultOwn } from '../host.ts';
import { h } from '../ui/dom.ts';
import { actions, saveAction } from './advisers.ts';
import { field, input, removeButton, savesOnEnter } from './own-adviser.ts';
import { knob } from './settings.ts';

export const mostActions = 20;
const longestName = 40;
const longestText = 1000;

export class OwnActionForm {
  readonly el = h('div', { class: 'own-adviser' });
  private readonly name = input('UI design');
  private readonly when = input('When a page, a style or a layout changes');
  private readonly check = h('textarea', { class: 'dialog-input' });
  private readonly said = h('div', { class: 'own-said', role: 'status' });
  private readonly command = h('span', { class: 'own-about' });
  private changes: boolean;

  constructor(private readonly old: ConsultOwn | undefined, private readonly done: () => void) {
    this.changes = old?.changes ?? false;
    this.name.maxLength = longestName;
    this.when.maxLength = this.check.maxLength = longestText;
    this.name.value = old?.name ?? '';
    this.when.value = old?.when ?? '';
    this.check.value = old?.check ?? '';
    this.check.rows = 2;
    this.check.placeholder = 'Spacing, contrast, small widths, use with the keyboard';
    this.name.addEventListener('input', () => this.show());
    const sends = h('button', { class: 'own-switch', role: 'switch', click: () => this.turn(sends) });
    const save = h('button', { class: 'dialog-button primary', click: () => this.save() }, 'Save');
    const remove = (): void => {
      saveAction(old?.id);
      done();
    };
    this.el.append(
      h('label', { class: 'own-field' }, h('span', {}, 'Name'), this.name, this.command),
      field('When Claude should suggest it', this.when, 'Claude still asks you first. Empty means only you start it.'),
      field('What the other AI should check', this.check),
      sends,
      this.said,
      h('div', { class: 'own-buttons' }, save, h('span', { class: 'space' }), old && removeButton(remove)),
    );
    savesOnEnter(this.el, () => this.save());
    this.changes = !this.changes;
    this.turn(sends);
    this.show();
  }

  focus(): void {
    this.name.focus();
  }

  private turn(button: HTMLElement): void {
    this.changes = !this.changes;
    button.ariaChecked = String(this.changes);
    button.replaceChildren('Send my uncommitted changes', knob(this.changes, button.isConnected));
  }

  private show(): void {
    this.command.textContent = `/consult ${actionId(this.name.value) || 'ui-design'}`;
    this.said.textContent = '';
  }

  private refuse(problem: string): void {
    this.said.textContent = problem;
    this.said.classList.add('bad');
    this.focus();
  }

  private save(): void {
    const name = this.name.value.trim();
    const id = actionId(name);
    if (!id) return this.refuse('Give it a name.');
    if (id !== this.old?.id && actions().some((other) => other.id === id)) return this.refuse('There is already an action with this name.');
    saveAction(this.old?.id, { id, name, when: this.when.value.trim(), check: this.check.value.trim(), changes: this.changes });
    this.done();
  }
}
