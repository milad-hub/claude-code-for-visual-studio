import { mascot } from '../character/mascot.ts';
import { post, postFiles } from '../host.ts';
import { calm, h } from '../ui/dom.ts';
import { state } from './state.ts';
import { composer, input } from './view.ts';

const landing = 900;
let landed = 0;
let inside = false;

const look = (now: 'dropping' | 'dropped' | ''): void => {
  clearTimeout(landed);
  composer.classList.toggle('dropping', now === 'dropping');
  composer.classList.toggle('dropped', now === 'dropped');
  if (now === 'dropped') landed = window.setTimeout(() => look(''), landing);
};

const mayDrop = (): boolean => state.ready && !inside;
const effect = ({ types, effectAllowed }: DataTransfer): 'copy' | 'move' => (effectAllowed === 'move' && !types.includes('Files') ? 'move' : 'copy');

function onDrag(event: DragEvent): void {
  event.preventDefault();
  const taken = mayDrop();
  event.dataTransfer!.dropEffect = taken ? effect(event.dataTransfer!) : 'none';
  look(taken ? 'dropping' : '');
}

function onDrop(event: DragEvent): void {
  event.preventDefault();
  const taken = mayDrop();
  look(taken && !calm() ? 'dropped' : '');
  if (!taken) return;
  const files = event.dataTransfer!.files;
  if (files.length) postFiles(files);
  else post({ kind: 'drop' });
  input.focus();
}

export function startDrop(): void {
  const sheets = ['', '', ''].map(() => h('i', { class: 'sheet' }));
  const catcher = h('div', { class: 'catcher' }, ...sheets);
  catcher.append(mascot());
  catcher.ariaHidden = 'true';
  composer.append(catcher, h('div', { class: 'drop-hint' }, 'Drop to attach'));
  document.addEventListener('dragstart', () => (inside = true));
  document.addEventListener('dragend', () => (inside = false));
  document.addEventListener('dragenter', onDrag);
  document.addEventListener('dragover', onDrag);
  document.addEventListener('drop', onDrop);
  document.addEventListener('dragleave', (event) => event.relatedTarget ?? look(''));
}
