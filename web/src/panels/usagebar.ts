import { h, spanText } from '../ui/dom.ts';
import type { CliEvent } from '../host.ts';

const hour = 3_600_000;
const windows: Record<string, { name: string; span: number }> = {
  session: { name: 'Session (5hr)', span: 5 * hour },
  weekly_all: { name: 'Weekly (7 day)', span: 168 * hour },
  weekly_opus: { name: 'Weekly Opus (7 day)', span: 168 * hour },
  weekly_sonnet: { name: 'Weekly Sonnet (7 day)', span: 168 * hour },
};
const tolerance = 5;

const two = (value: number): string => String(value).padStart(2, '0');

function clock(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const days = Math.floor(minutes / 1440);
  return `${days ? `${days}d ` : ''}${two(Math.floor((minutes % 1440) / 60))}:${two(minutes % 60)}`;
}

function describe(limit: CliEvent, now: number): string {
  const known = windows[limit.kind];
  const name = known?.name ?? String(limit.kind).replace(/_/g, ' ');
  const resets = Date.parse(limit.resets_at);
  if (!Number.isFinite(resets)) return `${name}: ${limit.percent}% used`;
  if (resets <= now) return `${name}: reset, not measured since`;
  const when = new Date(resets).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const text = `${name}: ${limit.percent}% used · resets in ${clock(resets - now)} (${when})`;
  if (!known) return text;
  const gone = Math.max(0, Math.min(100, Math.round(100 - ((resets - now) / known.span) * 100)));
  return `${text}, ${gone}% of the window gone: ${paceOf(limit.percent - gone)}`;
}

function paceOf(ahead: number): string {
  if (ahead > tolerance) return 'ahead of pace';
  return ahead < -tolerance ? 'under pace' : 'on pace';
}

export function drawUsageBar(button: HTMLElement, limits: CliEvent[], account: CliEvent | null, at: number): void {
  const now = Date.now();
  const current = limits.filter((limit) => !(Date.parse(limit.resets_at) <= now));
  const fullest = current.toSorted((a, b) => b.percent - a.percent)[0];
  button.hidden = !limits.length;
  if (!limits.length) return;
  const percent = Math.max(0, Math.min(100, Math.round(Number(fullest?.percent) || 0)));
  button.className = `usage-bar ${fullest?.severity ?? ''}`.trim();
  if (button.textContent !== `${percent}%`) {
    const fill = h('i');
    fill.style.width = `${percent}%`;
    button.replaceChildren(h('span', { class: 'usage-track' }, fill), `${percent}%`);
  }
  button.ariaLabel = `${percent}% of a usage limit used, open account and usage`;
  button.dataset.wide = '';
  button.dataset.tip = [String(account?.subscriptionType ?? 'Claude'), ...limits.map((limit) => describe(limit, now)), account?.email && String(account.email)]
    .filter(Boolean)
    .join('\n');
  const minutes = Math.floor((now - at) / 60_000);
  const updated = minutes < 1 ? 'just now' : `${spanText(minutes * 60_000).replace(/ 0s$/, '')} ago`;
  button.dataset.hint = `Updated ${updated} · click for details`;
}
