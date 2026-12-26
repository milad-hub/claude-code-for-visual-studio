import { closeDialog, dialogName, link, redrawDialog, showDialog } from '../ui/dialog.ts';
import { h, type Child } from '../ui/dom.ts';
import type { CliEvent } from '../host.ts';

export const usage = {
  data: null as CliEvent | null,
  model: (): string => '',
  blocked: (): string | undefined => undefined,
  compact: (): void => {},
  memory: (): void => {},
};

const order = ['used', 'free', 'buffer'];
const firstAgents = 5;
let everyAgent = false;

export function tokensText(count: number): string {
  if (count < 1000) return String(count);
  return count < 999_950 ? `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k` : `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}

const homePath = (path: string): string => path.replace(/^[A-Za-z]:\\Users\\[^\\]+(?=\\)/, '~').replace(/^\/(?:home|Users)\/[^/]+(?=\/)/, '~');

function amounts(title: Child, items: [string, number][], more?: Child): HTMLElement {
  return h(
    'div',
    { class: 'context-list' },
    h('h3', {}, title),
    ...items.map(([name, count]) => h('div', { class: 'context-item' }, h('span', {}, name), h('span', {}, tokensText(count)))),
    more ?? null,
  );
}

function draw(): Child[] {
  const { data } = usage;
  if (!data) return [];
  const max = data.rawMaxTokens || data.maxTokens || 1;
  const rows = ((data.categories ?? []) as CliEvent[])
    .filter((c) => order.includes(c.kind) && c.tokens > 0)
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const swatch = (c: CliEvent): string => `swatch ${c.kind === 'used' ? String(c.id ?? '').replace(/_/g, '-') : c.kind}`;
  const bar = h('div', { class: 'context-bar', role: 'img', label: `${data.percentage}% used` }, ...rows.map((c) => {
    const part = h('i', { class: swatch(c) });
    part.style.width = `${(c.tokens / max) * 100}%`;
    return part;
  }));
  const blocked = usage.blocked();
  const compact = h(
    'button',
    { class: 'dialog-button', title: blocked ?? 'Summarize to free up space', click: () => (closeDialog(), usage.compact()) },
    'Compact',
  );
  compact.disabled = !!blocked;
  compact.dataset.key = 'compact';
  const table = h(
    'table',
    { class: 'context-table' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Category'), h('th', {}, 'Tokens'), h('th', {}, '%'))),
    h(
      'tbody',
      {},
      ...rows.map((c) =>
        h(
          'tr',
          {},
          h('td', {}, h('i', { class: swatch(c) }), c.name),
          h('td', {}, c.tokens < 1000 ? String(c.tokens) : `${(c.tokens / 1000).toFixed(1)}k`),
          h('td', {}, `${((c.tokens / max) * 100).toFixed(1)}%`),
        ),
      ),
    ),
  );
  const files = ((data.memoryFiles ?? []) as CliEvent[]).map((f): [string, number] => [homePath(String(f.path)), f.tokens ?? 0]);
  const agents = ((data.agents ?? []) as CliEvent[]).map((a): [string, number] => [String(a.agentType), a.tokens ?? 0]).sort((a, b) => b[1] - a[1]);
  const hidden = agents.length - firstAgents;
  const toggle = link(everyAgent ? 'Show fewer' : `Show ${hidden} more`, () => ((everyAgent = !everyAgent), redrawDialog('context')));
  toggle.dataset.key = 'agents';
  const memory = h('button', { class: 'context-command', label: 'Open memory', click: usage.memory }, '/memory');
  return [
    h(
      'div',
      { class: 'context-top' },
      h('div', {}, h('div', {}, usage.model()), h('strong', {}, `${tokensText(data.totalTokens ?? 0)} / ${tokensText(max)} tokens (${data.percentage}%)`)),
      compact,
    ),
    bar,
    table,
    files.length > 0 && amounts(h('span', {}, 'Memory files', memory), files),
    agents.length > 0 && amounts('Custom agents', everyAgent ? agents : agents.slice(0, firstAgents), hidden > 0 && toggle),
  ];
}

export function openUsage(): void {
  if (!usage.data) return;
  everyAgent = false;
  showDialog({ name: 'context', title: 'Context usage', draw });
}

export const redrawUsage = (): void => void (dialogName() === 'context' && redrawDialog('context'));
