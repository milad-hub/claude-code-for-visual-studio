import { byId, h } from '../ui/dom.ts';
import type { CliEvent } from '../host.ts';
import { icon } from '../ui/icons.ts';

const storageKey = 'known-models';
const tips = [
  'Type /mcp to add and manage MCP servers.',
  'Type @ to mention a file.',
  'Type / to see every command.',
  'Paste a screenshot to show Claude what you see.',
  'Type /memory to see what Claude remembers.',
];
const tip = tips[Math.floor(Math.random() * tips.length)]!;

export function drawTip(shown: boolean): void {
  byId('welcome-tip').hidden = !shown;
  byId('welcome-tip').textContent = tip;
}

function knownModels(): string[] | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    return Array.isArray(saved) ? saved.map(String) : null;
  } catch {
    return null;
  }
}

export function drawModelNews(models: CliEvent[]): void {
  const card = byId('news');
  const ids = models.map((m) => String(m.resolvedModel ?? m.value));
  const known = knownModels();
  const remember = (): void => localStorage.setItem(storageKey, JSON.stringify([...new Set([...(known ?? []), ...ids])]));
  const fresh = known ? models.filter((m, i) => m.value !== 'default' && !known.includes(ids[i]!)) : [];
  const names = [...new Set(fresh.map((m) => String(m.displayName ?? m.value).replace(/\s*\(.*\)$/, '')))];
  if (!known && ids.length) remember();
  card.hidden = !names.length;
  if (!names.length) return;
  const close = h('button', { class: 'ghost', label: 'Dismiss', click: () => (remember(), void (card.hidden = true)) }, icon('close'));
  card.replaceChildren(
    h('div', {}, h('strong', {}, `New: ${new Intl.ListFormat('en').format(names)}`), h('span', {}, h('code', {}, '/model'), ' to switch')),
    close,
  );
}
