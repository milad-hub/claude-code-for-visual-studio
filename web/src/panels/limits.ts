import { timeText } from '../ui/dom.ts';
import type { CliEvent } from '../host.ts';

export interface Limit { text: string; resets: number; resetsText: string; credits: boolean }

const names: Record<string, string> = { five_hour: '5-hour limit', seven_day: 'weekly limit' };
const warnAt = 0.9;

export function findLimit(info: CliEvent | undefined): Limit | null {
  const windows = Object.entries(names).flatMap(([key, name]) => {
    const found = info?.[key] ?? Object.values(info ?? {}).find((v) => v && typeof v === 'object' && key in v)?.[key];
    return found && typeof found.utilization === 'number'
      ? [
          {
            name,
            used: found.utilization as number,
            warned: found.status === 'allowed_warning',
            resets: Number(found.resetsAt) * 1000,
            refused: found.status === 'rejected',
          },
        ]
      : [];
  });
  const worst = windows.filter((w) => w.refused || w.warned || w.used >= warnAt).sort((a, b) => b.used - a.used)[0];
  if (!worst) return null;
  const soon = worst.resets - Date.now() < 86_400_000;
  const day = soon ? '' : `${new Date(worst.resets).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} `;
  return {
    text: worst.refused || worst.used >= 1 ? `You've reached your ${worst.name}` : `You've used ${Math.floor(worst.used * 100)}% of your ${worst.name}`,
    resets: worst.resets,
    resetsText: `${day}at ${timeText(worst.resets)}`,
    credits: !!info?.overageEnabled,
  };
}
