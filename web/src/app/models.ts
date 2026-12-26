import { post } from '../host.ts';
import { calm, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { type Group, type Item } from '../ui/menu.ts';
import { render } from './render.ts';
import { knob, toggleUltracode } from './settings.ts';
import { effortNames, model, modes, prefer, state } from './state.ts';
import { input, menu, modeButton, pill } from './view.ts';

function setModel(value: string): void {
  state.model = value;
  state.planModel = '';
  prefer({ model: value === 'default' ? undefined : value });
  if (state.alive) post({ kind: 'setModel', value });
  render();
}

function setEffort(value: string): void {
  if (value === state.effort) return;
  state.effort = value;
  prefer({ effort: value });
  if (state.alive) post({ kind: 'setEffort', value });
  render();
}

export function setMode(value: string): void {
  state.mode = value;
  prefer({ mode: value });
  if (state.alive) post({ kind: 'setMode', value });
  render();
}

let shownRatio = '';

function slider(levels: string[]): HTMLElement {
  const current = Math.max(0, levels.indexOf(state.effort));
  const at = (i: number): string => String(levels.length < 2 ? 0 : i / (levels.length - 1));
  const fill = h('span', { class: 'slider-fill' });
  const knob = h('span', { class: 'slider-knob' });
  fill.style.setProperty('--ratio', at(current));
  knob.style.setProperty('--ratio', at(current));
  if (shownRatio && shownRatio !== at(current) && !calm()) {
    const timing = { duration: 180, easing: 'cubic-bezier(.165, .84, .44, 1)' };
    const place = (ratio: string, inset: number): string => `calc(${inset}px + (100% - 18px) * ${ratio})`;
    fill.animate([{ width: place(shownRatio, 18) }, { width: place(at(current), 18) }], timing);
    knob.animate([{ left: place(shownRatio, 2) }, { left: place(at(current), 2) }], timing);
  }
  shownRatio = at(current);
  const stops = levels.map((level, i) => {
    const stop = h('span', { class: i <= current ? 'slider-stop on' : 'slider-stop', click: (event) => (event.stopPropagation(), pickEffort(level)) });
    stop.style.setProperty('--ratio', at(i));
    return stop;
  });
  const el = h('span', { class: 'slider', role: 'slider', label: 'Effort' }, fill, ...stops, knob);
  el.setAttribute('aria-valuetext', effortNames[state.effort] ?? state.effort);
  return el;
}

function pickEffort(level: string): void {
  setEffort(level);
  menu.refresh();
}

export function effortItem(): Item[] {
  const levels = model()?.supportedEffortLevels ?? [];
  if (!levels.length) return [];
  const move = (step: number): void => pickEffort(levels[Math.max(0, Math.min(levels.length - 1, levels.indexOf(state.effort) + step))]!);
  return [
    {
      label: 'Effort',
      detail: `(${effortNames[state.effort] ?? 'Default'})`,
      right: slider(levels),
      keepOpen: true,
      run: () => pickEffort(levels[(levels.indexOf(state.effort) + 1) % levels.length]!),
      key: (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return false;
        move(event.key === 'ArrowRight' ? 1 : -1);
        return true;
      },
    },
  ];
}

export const ultracodeItem = (detail?: string): Item[] =>
  state.ultracodeAvailable
    ? [
        {
          label: 'Ultracode',
          detail,
          tip: 'Run dynamic workflows on every task (this session only)',
          right: knob(state.ultracode),
          keepOpen: true,
          run: toggleUltracode,
        },
      ]
    : [];

let allModels = false;

function modelGroups(): Group[] {
  const items = state.models.map((m): Item => ({
    label: m.displayName,
    detail: m.description,
    checked: m.value === state.model,
    run: () => setModel(m.value),
  }));
  const more: Item[] =
    items.length > 5
      ? [
          {
            label: 'More models',
            quiet: true,
            right: icon(allModels ? 'up' : 'down', 12),
            keepOpen: true,
            run: () => ((allModels = !allModels), menu.update(modelGroups())),
          },
        ]
      : [];
  return [{ title: 'Model', items: [...items.slice(0, 5), ...more, ...(allModels ? items.slice(5) : [])] }, { items: [...effortItem(), ...ultracodeItem()] }];
}

export function openModels(): void {
  if (menu.kind === 'model') return menu.close();
  allModels = model() ? state.models.indexOf(model()!) >= 5 : false;
  menu.open(
    { kind: 'model', label: 'Model', groups: modelGroups(), refresh: () => menu.update(modelGroups()), empty: 'Loading models…', closed: () => input.focus() },
    pill,
  );
}

export function openModes(): void {
  if (menu.kind === 'modes') return menu.close();
  const items = modes.map((m): Item => ({ label: m.label, detail: m.detail, icon: m.icon, checked: m.value === state.mode, run: () => setMode(m.value) }));
  menu.open(
    {
      kind: 'modes',
      label: 'Mode',
      groups: [{ title: 'Mode', hint: () => h('span', {}, h('kbd', {}, 'Shift'), ' ', h('kbd', {}, 'Tab'), ' to switch'), items }],
      closed: () => input.focus(),
    },
    modeButton,
  );
}
