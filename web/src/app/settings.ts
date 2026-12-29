import { post } from '../host.ts';
import { openStyleForm } from '../panels/styles.ts';
import { byId, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { type Item } from '../ui/menu.ts';
import { sendWithCtrl } from '../ui/send-key.ts';
import { showNotice } from './notice.ts';
import { render } from './render.ts';
import { prefer, preferences, state } from './state.ts';
import { checkUpdate, updateBar } from './updates.ts';
import { input, menu } from './view.ts';

export function toggleFast(): void {
  state.fast = !state.fast;
  post({ kind: 'setFastMode', on: state.fast });
  render();
}

let flipped = false;
export const knob = (on: boolean): HTMLElement =>
  h('span', { class: `switch${on ? ' on' : ''}${flipped ? ' flipped' : ''}`, role: 'img', label: on ? 'On' : 'Off' });

export function flip(change: () => void): void {
  change();
  flipped = true;
  menu.refresh();
  flipped = false;
  const moved = document.querySelector('.switch.flipped');
  moved?.addEventListener('animationend', () => moved.classList.remove('flipped'), { once: true });
}

export function toggleSuggestions(): void {
  flip(() => {
    prefer({ suggestions: preferences.suggestions === false });
    state.suggestion = '';
    render();
  });
}

export function toggleSaveAll(): void {
  flip(() => {
    prefer({ saveAll: !preferences.saveAll });
    post({ kind: 'setSaveAll', on: !!preferences.saveAll });
  });
}

export function toggleReadDebugger(): void {
  flip(() => {
    prefer({ readDebugger: !preferences.readDebugger });
    post({ kind: 'setReadDebugger', on: !!preferences.readDebugger });
  });
}

export function toggleFlash(): void {
  flip(() => prefer({ flash: preferences.flash === false }));
}

export function toggleNotify(): void {
  flip(() => prefer({ notify: !preferences.notify }));
}

export function toggleUpdateCheck(): void {
  flip(() => {
    prefer({ updateCheck: preferences.updateCheck === false, skippedUpdate: undefined });
    updateBar.hidden = true;
    checkUpdate();
  });
}

export function applyView(): void {
  document.body.classList.toggle('focus-view', !!preferences.focusView);
  document.body.classList.toggle('loose-prompts', preferences.pinPrompt === false);
  sendWithCtrl(!!preferences.ctrlEnter);
}

export function toggleFocusView(): void {
  flip(() => {
    prefer({ focusView: !preferences.focusView });
    applyView();
  });
}

export function togglePinPrompt(): void {
  flip(() => {
    prefer({ pinPrompt: preferences.pinPrompt === false });
    applyView();
  });
}

export function toggleCtrlEnter(): void {
  flip(() => {
    prefer({ ctrlEnter: !preferences.ctrlEnter });
    applyView();
  });
}

export function toggleEscStops(): void {
  flip(() => prefer({ escStops: preferences.escStops === false }));
}

export function openStyles(): void {
  const styles = state.styles.length ? state.styles : ['default'];
  const items = styles.map((name): Item => ({ label: name === 'default' ? 'Default' : name, checked: name === state.style, run: () => setStyle(name) }));
  const custom: Item[] = [{ label: 'Build a custom style', right: icon('right', 14), run: openStyleForm }];
  menu.open(
    { kind: 'styles', label: 'Output style', groups: [{ title: 'Output style', items }, { items: custom }], closed: () => input.focus() },
    byId('commands'),
  );
}

function setStyle(name: string): void {
  if (!state.alive) return showNotice('Start a session first.');
  state.style = name;
  post({ kind: 'setOutputStyle', value: name });
}

export function toggleUltracode(): void {
  flip(() => {
    state.ultracode = !state.ultracode;
    post({ kind: 'setUltracode', on: state.ultracode });
  });
}

export function toggleSwitchOnFlag(): void {
  flip(() => {
    state.switchOnFlag = !state.switchOnFlag;
    prefer({ switchOnFlag: state.switchOnFlag });
    if (state.alive) post({ kind: 'setSwitchOnFlag', on: state.switchOnFlag });
  });
}
