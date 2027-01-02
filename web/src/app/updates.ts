import { post } from '../host.ts';
import { byId, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { say } from '../ui/say.ts';
import { leave, newSession } from './session.ts';
import { prefer, preferences, state } from './state.ts';

export const updateBar = byId('update');
let updating = '';
export const checkUpdate = (): void => void (state.ready && preferences.updateCheck !== false && post({ kind: 'checkUpdate' }));

export function onUpdate(current: string, newer: string | null): void {
  if (preferences.updateCheck === false) return;
  if (newer && newer !== updating && newer !== preferences.skippedUpdate) {
    updating = '';
    drawUpdate(`Claude Code ${newer} is available. You have ${current}.`, 'Update', () => runUpdate(newer), newer);
  } else if (!newer && updating) {
    updating = '';
    drawUpdate(`Claude Code is now ${current}. New sessions use it.`, 'New session', () => {
      updateBar.hidden = true;
      leave(newSession);
    });
  } else if (!newer) updateBar.hidden = true;
}

function runUpdate(version: string): void {
  updating = version;
  post({ kind: 'openTerminal', update: true });
  drawUpdate(`Finish the update to ${version} in the terminal.`, 'Try again', () => runUpdate(version), version);
}

function drawUpdate(text: string, action: string, run: () => void, skip = ''): void {
  const dismiss = (): void => {
    if (skip) prefer({ skippedUpdate: skip });
    updateBar.hidden = true;
  };
  fillBar(updateBar, text, action, run, dismiss);
}

export function fillBar(bar: HTMLElement, text: string, action: string, run: () => void, dismiss: () => void): void {
  bar.replaceChildren(
    h('span', { class: 'update-text' }, text),
    h('button', { class: 'secondary', click: run }, action),
    h('button', { class: 'ghost', label: 'Dismiss', click: dismiss }, icon('close', 14)),
  );
  bar.hidden = false;
  say(text);
}

export function startUpdates(): void {
  setInterval(checkUpdate, 6 * 3_600_000);
  addEventListener('focus', () => updating && checkUpdate());
}
