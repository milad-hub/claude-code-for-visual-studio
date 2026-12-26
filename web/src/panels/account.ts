import { type CliEvent, post } from '../host.ts';
import { closeDialog, link, note } from '../ui/dialog.ts';
import { type Child, h, timeText } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { button, first, https, info, redrawPanels } from './shared.ts';

let period: 'day' | 'week' = 'day';
const limitNames: Record<string, string> = {
  session: '5-hour limit',
  weekly_all: 'Weekly limit',
  weekly_opus: 'Weekly Opus limit',
  weekly_sonnet: 'Weekly Sonnet limit',
};
const limitWindows: [string, string][] = [
  ['five_hour', 'session'],
  ['seven_day', 'weekly_all'],
  ['seven_day_opus', 'weekly_opus'],
  ['seven_day_sonnet', 'weekly_sonnet'],
];

export function usageLimits(usage: CliEvent | null | undefined): CliEvent[] {
  const all = usage?.rate_limits;
  const ready = all?.limits ?? usage?.limits;
  if (Array.isArray(ready) && ready.length) return ready;
  const { warning = 75, critical = 90 } = all?.meter ?? {};
  return limitWindows.flatMap(([key, kind]) => {
    const used = all?.[key]?.utilization;
    if (typeof used !== 'number') return [];
    const calm = used >= warning ? 'warning' : 'normal';
    return [{ kind, percent: Math.round(used), resets_at: all[key].resets_at, severity: used >= critical ? 'critical' : calm }];
  });
}

function countdown(time: number): string {
  const total = Math.max(0, Math.ceil((time - Date.now()) / 1000));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days) return `in ${days}d ${hours}h`;
  return `in ${hours ? `${hours}h ` : ''}${hours || minutes ? `${minutes}m ` : ''}${total % 60}s`;
}

setInterval(() => {
  for (const count of document.querySelectorAll<HTMLElement>('.limit-count')) count.textContent = countdown(Number(count.dataset.at));
}, 1000);

function level(percent: number): string {
  if (percent >= 100) return 'full';
  return percent >= 80 ? 'high' : '';
}

function resetText(at: string): Child[] {
  const time = Date.parse(at);
  if (!Number.isFinite(time)) return [];
  const count = h('span', { class: 'limit-count' }, countdown(time));
  count.dataset.at = String(time);
  const day =
    new Date(time).toDateString() === new Date().toDateString()
      ? ''
      : `${new Date(time).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} `;
  return [`Resets ${day}at ${timeText(time)} · `, count];
}

const whole = (percent: number): number => Math.max(0, Math.min(100, Math.round(percent)));

function bar(percent: number): HTMLElement {
  const fill = h('i');
  fill.style.width = `${percent}%`;
  return h('div', { class: 'limit-track', role: 'img', label: `${percent}% used` }, fill);
}

function limitView(limit: CliEvent): HTMLElement {
  const percent = Math.max(0, Math.min(100, Number(limit.percent) || 0));
  const name = limitNames[limit.kind] ?? String(limit.kind).replace(/_/g, ' ');
  return h(
    'div',
    { class: `limit-usage ${level(percent)}` },
    h('div', { class: 'limit-head' }, h('span', {}, name), h('span', { class: 'limit-percent' }, `${percent}%`)),
    h('div', { class: 'dialog-detail' }, ...resetText(String(limit.resets_at))),
    bar(percent),
  );
}

function creditsView(extra: CliEvent): HTMLElement {
  const money = (value: number): string => moneyText(value, extra.decimal_places ?? 2, extra.currency);
  const spent = Number(extra.used_credits) || 0;
  const most = Number(extra.monthly_limit) || 0;
  const share = whole(typeof extra.utilization === 'number' ? extra.utilization : (spent / (most || Infinity)) * 100);
  const limited = extra.is_enabled && most > 0;
  const used = extra.is_enabled ? `${money(spent)}${most ? ` / ${money(most)}` : ''} spent` : 'Off';
  const out = extra.disabled_reason === 'out_of_credits';
  return h(
    'div',
    { class: `limit-usage ${level(share)}` },
    h('div', { class: 'limit-head' }, h('span', {}, 'Usage credits'), limited && h('span', { class: 'limit-percent' }, `${share}%`)),
    out ? h('div', { class: 'dialog-warn credits' }, icon('warning', 16), 'You’re out of usage credits') : h('div', { class: 'dialog-detail' }, used),
    limited && bar(share),
  );
}

function usageNote(usage: CliEvent | null | undefined): HTMLElement | null {
  if (!info.alive()) return note('Start a session to see usage.', 'quiet');
  if (!usage) return note('Loading…', 'quiet');
  if (usage.error) return note(`Could not load usage. ${usage.error}`, 'bad');
  return usage.rate_limits_available === false ? note('Usage limits are not available for this account.', 'quiet') : null;
}

export function drawAccount(): Child[] {
  const account = info.account ?? {};
  const usage = info.usage;
  const extra = usage?.rate_limits?.extra_usage;
  const plan = [account.subscriptionType, account.organization].filter(Boolean).join(' · ');
  return [
    h('div', { class: 'dialog-account' }, h('strong', {}, String(account.email ?? 'Not signed in')), h('span', {}, plan)),
    h(
      'div',
      { class: 'dialog-section' },
      usageNote(usage),
      ...usageLimits(usage).map(limitView),
      extra?.shows_credits || extra?.is_enabled ? creditsView(extra) : null,
      link('Manage usage on claude.ai', () => https('https://claude.ai/settings/usage')),
    ),
    usage?.behaviors ? contributing(usage.behaviors) : null,
  ];
}

function moreShares(rest: number): HTMLElement {
  const more = button('', () => {
    allShares = !allShares;
    redrawPanels();
  }, `usage-more${allShares ? ' on' : ''}`);
  more.append(allShares ? 'Show fewer' : `Show ${rest} more`, icon('down', 11));
  more.ariaExpanded = String(allShares);
  more.dataset.key = 'shares';
  return more;
}

const moneyText = (value: number, places: number, currency?: string): string => {
  const amount = value / 10 ** places;
  try {
    return new Intl.NumberFormat([], { style: 'currency', currency, minimumFractionDigits: places, maximumFractionDigits: places }).format(amount);
  } catch {
    return `${amount.toFixed(places)} ${currency ?? ''}`.trim();
  }
};

const sharesShown = 5;
let allShares = false;

function contributing(behaviors: CliEvent): HTMLElement {
  const data = behaviors[period] as CliEvent | undefined;
  const choose = (value: 'day' | 'week', text: string): HTMLElement => {
    const el = button(text, () => {
      period = value;
      redrawPanels();
    }, `segment${period === value ? ' on' : ''}`);
    el.setAttribute('aria-pressed', String(period === value));
    el.dataset.key = `period:${value}`;
    return el;
  };
  const recommendations = (data?.recommendations ?? []) as CliEvent[];
  const fix = data?.fix;
  const kinds: [string, string, string][] = [['skills', 'Skill', '/'], ['mcp_servers', 'MCP', ''], ['plugins', 'Plugin', ''], ['agents', 'Agent', '']];
  const shares = kinds
    .flatMap(([field, kind, prefix]) =>
      ((data?.[field] ?? []) as CliEvent[]).map((item) => ({ name: `${prefix}${item.name}`, kind, pct: Number(item.pct) || 0 })),
    )
    .sort((a, b) => b.pct - a.pct);
  const rest = shares.length - sharesShown;
  const line = (pct: number, ...text: Child[]): HTMLElement =>
    h('div', { class: 'usage-line' }, h('span', { class: 'usage-pct' }, `${pct}%`), h('span', { class: 'dialog-text' }, ...text));
  return h(
    'div',
    { class: 'dialog-section' },
    h('h3', {}, 'What’s contributing to your limits usage?'),
    h('div', { class: 'dialog-sub' }, 'Approximate · sessions on this machine only'),
    h(
      'div',
      { class: 'usage-period' },
      h('div', { class: 'segments', role: 'group', label: 'Period' }, choose('day', 'Day'), choose('week', 'Week')),
      h('span', { class: 'dialog-detail' }, `${period === 'day' ? 'Last 24h' : 'Last 7d'} · shares overlap`),
    ),
    ...recommendations.map((r) =>
      line(Number(r.pct) || 0, h('span', {}, String(r.title)), r.detail ? h('span', { class: 'dialog-detail' }, String(r.detail)) : null),
    ),
    recommendations.length ? null : note('Nothing to suggest yet.', 'quiet'),
    fix?.messages?.length
      ? h(
          'div',
          { class: 'dialog-buttons usage-fix' },
          button(`Fix ${fix.keys?.length ?? fix.messages.length} of ${recommendations.length}`, () => {
            info.draft((fix.messages as string[]).join('\n\n'));
            closeDialog(false);
          }),
        )
      : null,
    shares.length ? h('div', { class: 'dialog-sub usage-shares' }, '% of usage') : null,
    ...shares
      .slice(0, allShares ? shares.length : sharesShown)
      .map((s) => line(s.pct, h('span', {}, s.name, ' ', h('span', { class: 'dialog-detail' }, s.kind)))),
    rest > 0 ? moreShares(rest) : null,
  );
}

export function drawSignOut(): Child[] {
  return [
    note('This signs Claude Code out on this computer, in every app that uses it, not only in Visual Studio. A terminal opens to finish.'),
    h(
      'div',
      { class: 'dialog-buttons' },
      button('Sign out', () => {
        post({ kind: 'openTerminal', account: 'logout' });
        closeDialog();
      }, 'dialog-button primary'),
      first(button('Cancel', () => closeDialog())),
    ),
  ];
}
