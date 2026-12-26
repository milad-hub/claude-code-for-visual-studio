import { at, hour, initialize as sample, panels } from '../../../../web/demo/replies.ts';

export const version = '2.1.358';

const categories = [
  { id: 'system_prompt', name: 'System prompt', tokens: 3567, color: 'promptBorder', kind: 'used' },
  { id: 'messages', name: 'Messages', tokens: 16_433, color: 'purple_FOR_SUBAGENTS_ONLY', kind: 'used' },
  { id: 'free', name: 'Free space', tokens: 180_000, color: 'promptBorder', kind: 'free' },
];

export const modelName = (value) => sample.models.find((model) => model.value === value)?.resolvedModel ?? value;

export const initialize = ({ mode }) => ({ ...sample, claude_code_version: version, current_permission_mode: mode });

export const replies = {
  ...Object.fromEntries(Object.entries(panels).map(([name, value]) => [name, () => value])),
  get_context_usage: ({ model }) => ({ categories, totalTokens: 20_000, maxTokens: 200_000, rawMaxTokens: 200_000, percentage: 10, gridRows: [], model: modelName(model), memoryFiles: [], mcpTools: [], agents: [], isAutoCompactEnabled: true }),
  get_settings: ({ effort, model }) => ({ effective: {}, sources: [], applied: { model: modelName(model), effort: effort ?? null, ultracode: false, ultracodeAvailable: false } }),
  get_usage: () => ({
    session: { total_cost_usd: 0, total_lines_added: 0, total_lines_removed: 0 },
    rate_limits_available: true,
    rate_limits: {
      limits: [
        { kind: 'session', percent: 10, resets_at: at(2.4 * hour), severity: 'normal' },
        { kind: 'weekly_all', percent: 40, resets_at: at(26 * hour), severity: 'normal' },
      ],
    },
  }),
};
