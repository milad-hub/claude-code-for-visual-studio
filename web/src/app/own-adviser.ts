import type { AdviserModel, OwnAdviser } from '../host.ts';
import { type Child, h } from '../ui/dom.ts';

type Type = OwnAdviser['type'];
interface Hooks { save: (item: OwnAdviser) => void; remove?: () => void; test: (item: OwnAdviser) => void }

const types: [Type, string, string, string, string][] = [
  ['server', 'Server', 'Address', 'http://localhost:8080/v1', 'Any server with the API format of OpenAI: llama.cpp, vLLM, LM Studio, Ollama and others.'],
  ['command', 'Command', 'Command', 'ollama run qwen3', 'It gets the question as input and prints the answer.'],
  ['acp', 'Agent', 'Command', 'my-agent acp', 'An agent that speaks the Agent Client Protocol. It needs a read-only mode.'],
];

export class OwnAdviserForm {
  readonly el = h('div', { class: 'own-adviser' });
  private readonly name = input('My local model');
  private readonly place = input('');
  private readonly key = input('MY_AI_KEY');
  private readonly placeName = h('span');
  private readonly about = h('span', { class: 'own-about' });
  private readonly said = h('div', { class: 'own-said', role: 'status' });
  private readonly keyField = field('Key, only if it needs one', this.key, 'The name of an environment variable. The key itself is never saved.');
  private readonly tabs: HTMLButtonElement[];

  constructor(private item: OwnAdviser, private readonly hooks: Hooks) {
    this.name.value = item.name;
    this.place.value = item.place;
    this.key.value = item.key ?? '';
    this.tabs = types.map(([type, label]) => h('button', { class: 'segment', click: () => this.turn(type) }, label));
    const save = h('button', { class: 'dialog-button primary', click: () => hooks.save(this.read()) }, 'Save');
    const test = h('button', { class: 'dialog-button', click: () => this.test() }, 'Test');
    this.el.append(
      field('Name', this.name),
      h('div', { class: 'own-types' }, h('div', { class: 'segments', role: 'group', label: 'How it is reached' }, ...this.tabs), this.about),
      h('label', { class: 'own-field' }, this.placeName, this.place),
      this.keyField,
      this.said,
      h('div', { class: 'own-buttons' }, save, test, h('span', { class: 'space' }), hooks.remove && removeButton(hooks.remove)),
    );
    savesOnEnter(this.el, () => hooks.save(this.read()));
    this.turn(item.type);
  }

  focus(): void {
    this.name.focus();
  }

  tried(models: AdviserModel[] | undefined, problem?: string): void {
    const names = (models ?? []).map(({ name }) => name);
    const more = names.length > 3 ? ` and ${names.length - 3} more` : '';
    this.tell(problem ?? (names.length ? `It works: ${names.slice(0, 3).join(', ')}${more}` : 'Found.'), !!problem);
  }

  tell(text: string, bad = false): void {
    this.said.textContent = text;
    this.said.classList.toggle('bad', bad);
  }

  private read(): OwnAdviser {
    const key = this.item.type === 'server' ? this.key.value.trim() : '';
    return { ...this.item, name: this.name.value.trim(), place: this.place.value.trim(), key: key || null };
  }

  private test(): void {
    this.tell('Testing…');
    this.hooks.test({ ...this.read(), name: this.name.value.trim() || 'Test' });
  }

  private turn(type: Type): void {
    this.item = { ...this.item, type };
    types.forEach(([id, , label, example, about], i) => {
      const on = id === type;
      this.tabs[i]!.classList.toggle('on', on);
      this.tabs[i]!.setAttribute('aria-pressed', `${on}`);
      if (!on) return;
      this.placeName.textContent = label;
      this.place.placeholder = example;
      this.about.textContent = about;
    });
    this.keyField.hidden = type !== 'server';
    this.tell('');
  }
}

export function savesOnEnter(form: HTMLElement, save: () => void): void {
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') return;
    event.stopPropagation();
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    save();
  });
}

export function removeButton(remove: () => void): HTMLElement {
  let sure = false;
  const button = h('button', { class: 'dialog-button', click: () => {
    if (sure) return remove();
    sure = true;
    button.textContent = 'Remove for good?';
    button.classList.add('danger');
  } }, 'Remove');
  return button;
}

export function input(example: string): HTMLInputElement {
  const el = h('input', { class: 'dialog-input' });
  el.placeholder = example;
  el.spellcheck = false;
  return el;
}

export const field = (label: string, el: HTMLElement, about?: Child): HTMLElement =>
  h('label', { class: 'own-field' }, h('span', {}, label), el, about && h('span', { class: 'own-about' }, about));
