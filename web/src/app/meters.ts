import { type CliEvent, post } from '../host.ts';
import { redrawUsage, usage } from '../panels/context.ts';
import { type Limit } from '../panels/limits.ts';
import { usageLimits } from '../panels/account.ts';
import { openPanel } from '../panels/panels.ts';
import { info, redrawPanels } from '../panels/shared.ts';
import { activeTasks, backgroundTasks } from '../panels/tasks.ts';
import { drawUsageBar } from '../panels/usagebar.ts';
import { byId, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { say } from '../ui/say.ts';
import { state } from './state.ts';

let dismissedLimit = 0;
const usageBar = byId('usage');
let usageAt = 0;

export function drawTasks(): void {
  const chip = byId('tasks');
  const count = activeTasks().length;
  const away = backgroundTasks().length === count;
  chip.hidden = !count;
  const kind = away ? 'background task' : 'task';
  const running = count === 1 ? `A ${kind} is` : `${count} ${kind}s are`;
  chip.dataset.tip = `${running} running · Click to open the agent map`;
  chip.replaceChildren(h('span', { class: 'task-dot live' }, icon('task', 14)), count === 1 ? '1 task' : `${count} tasks`);
}

export function drawContext(data: CliEvent): void {
  state.context = data;
  const ring = byId('context');
  const buffer = (data.categories as CliEvent[] | undefined)?.find((c) => c.kind === 'buffer')?.tokens ?? 0;
  const room = (data.rawMaxTokens ?? 0) - buffer;
  const used = Math.round(Math.min(100, Math.max(0, room > 0 ? (data.totalTokens / room) * 100 : data.percentage)));
  ring.hidden = false;
  ring.style.setProperty('--used', `${used}%`);
  ring.dataset.tip = `${100 - used}% of context remaining${buffer ? ' until auto-compact' : ''}.`;
  ring.dataset.hint = 'Click to see usage or compact.';
  ring.ariaLabel = `${used}% of context used, see usage or compact`;
  usage.data = data;
  redrawUsage();
}

export function drawLimit(limit: Limit | null): void {
  const box = byId('limit');
  const was = box.hidden;
  box.hidden = !limit || limit.resets === dismissedLimit;
  if (!limit) return;
  if (was && !box.hidden) say(`${limit.text}, resets ${limit.resetsText}`);
  const usage = (label: string, style: string): HTMLElement =>
    h('button', { class: style, click: () => post({ kind: 'openLink', url: 'https://claude.ai/settings/usage' }) }, label);
  const close = h('button', { class: 'ghost', label: 'Dismiss', click: () => ((dismissedLimit = limit.resets), (box.hidden = true)) }, icon('close', 14));
  box.replaceChildren(
    icon('warning'),
    h(
      'div',
      { class: 'limit-text' },
      h('div', {}, h('strong', {}, limit.text), ` · resets ${limit.resetsText}${limit.credits ? ' · continue with usage credits' : ''}`),
    ),
    h('div', { class: 'limit-side' }, close, usage(limit.credits ? 'View usage' : 'Get more usage', 'limit-more')),
  );
}

export function onUsage(data: CliEvent): void {
  usageAt = Date.now();
  info.usage = { ...data, behaviors: data.behaviors ?? info.usage?.behaviors };
  drawUsage();
  redrawPanels();
}

function drawUsage(): void {
  const usage = info.usage;
  drawUsageBar(usageBar, usage && !usage.error && usage.rate_limits_available !== false ? usageLimits(usage) : [], info.account ?? null, usageAt);
}

const usageEvery = 300_000;

export function startUsage(): void {
  usageBar.addEventListener('click', () => openPanel('account'));
  for (const type of ['pointerenter', 'focus']) usageBar.addEventListener(type, drawUsage);
  setInterval(() => state.alive && document.visibilityState === 'visible' && post({ kind: 'usage' }), usageEvery);
}
