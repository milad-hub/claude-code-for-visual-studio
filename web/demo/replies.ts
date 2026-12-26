import type { CliEvent } from '../src/host.ts';

const levels = ['low', 'medium', 'high', 'xhigh', 'max'];
const model = (value: string, resolvedModel: string, displayName: string, description: string): CliEvent => ({ value, resolvedModel, displayName, description, supportedEffortLevels: levels, supportsFastMode: true });
export const initialize = {
  models: [
    model('default', 'claude-opus-5-5', 'Default (recommended)', 'Opus 5.5 · For complex work and everyday tasks'),
    model('opus', 'claude-opus-5-5', 'Opus 5.5', 'For complex work and everyday tasks'),
    model('sonnet', 'claude-sonnet-5-5', 'Sonnet 5.5', 'Most efficient for simpler tasks'),
    model('fable', 'claude-fable-5-2', 'Fable 5.2', 'For your toughest challenges'),
    model('haiku', 'claude-haiku-5-5', 'Haiku 5.5', 'Fastest for quick answers'),
    model('claude-opus-5', 'claude-opus-5', 'Opus 5', 'For complex work and everyday tasks'),
  ],
  commands: [
    { name: 'compact', description: 'Free up context by summarizing the conversation so far', argumentHint: '<instructions>' },
    { name: 'usage', description: 'Show plan usage' },
  ],
  current_permission_mode: 'auto',
  fast_mode_state: 'off',
  output_style: 'default',
  available_output_styles: ['default', 'Proactive', 'Concise', 'Explanatory', 'Learning'],
  user_output_styles_dir: 'C:\\Users\\you\\.claude\\output-styles',
  account: { email: 'you@example.com', subscriptionType: 'Claude Pro', organization: 'Example' },
  claude_code_version: '2.1.353',
};
export const hour = 3_600_000;
export const at = (ms: number): string => new Date(Date.now() + ms).toISOString();
export const server = (name: string, scope: string, status: string, transport = 'stdio'): CliEvent => ({ name, scope, status, transport, source: scope });
export const panels: Record<string, unknown> = {
  mcp_status: { mcpServers: [server('github', 'user', 'connected', 'http'), server('playwright', 'user', 'connected'), server('Claude Docs', 'claudeai', 'connected', 'http'), server('Calendar', 'claudeai', 'needs-auth', 'http'), { ...server('plugin:context7:context7', 'dynamic', 'failed'), source: 'plugin', error: 'Connection closed' }, server('old-tools', 'project', 'disabled')] },
  get_skills_dialog: { skills: [{ name: 'review', display_name: 'review', description: 'Review the current diff for correctness bugs and broken project rules', source: 'user', tokens: 260, state: 'on' }, { name: 'deploy', display_name: 'deploy', description: 'Build, test and publish the app', source: 'plugin', tokens: 110, state: 'user-invocable-only' }, { name: 'old', display_name: 'old', description: 'A command that is turned off', source: 'user', tokens: 40, state: 'off' }] },
  get_hooks_listing: { eventCatalog: [{ name: 'PreToolUse', summary: 'Before tool execution', supportsMatcher: true }, { name: 'PostToolUse', summary: 'After tool execution', supportsMatcher: true }, { name: 'Stop', summary: 'When Claude finishes', supportsMatcher: false }, { name: 'SessionStart', summary: 'When a session starts', supportsMatcher: true }], events: [{ name: 'PreToolUse', summary: 'Before tool execution', hookCount: 1 }, { name: 'PostToolUse', summary: 'After tool execution', hookCount: 1 }, { name: 'Stop', summary: 'When Claude finishes', hookCount: 0 }], hooks: [{ event: 'PreToolUse', matcher: 'Bash', source: 'userSettings', sourceLabel: 'User settings (~/.claude/settings.json)', type: 'command', displayText: 'node ~/.claude/hooks/check-command.js --strict --log ~/.claude/logs/commands.log', editable: { matcher: 'Bash', config: { type: 'command', command: 'node ~/.claude/hooks/check-command.js --strict --log ~/.claude/logs/commands.log', timeout: 5, shell: 'bash' } } }, { event: 'PostToolUse', matcher: 'Edit|Write', source: 'pluginHook', pluginName: 'format@demo', sourceLabel: 'Plugin', type: 'command', displayText: 'dotnet format --verify-no-changes' }], policy: {} },
  get_memory_dialog: { files: [{ kind: 'user', label: 'User instructions', exists: true }, { kind: 'project', label: 'Project instructions', exists: false }], folders: [{ kind: 'auto', path: 'C:\\Users\\you\\.claude\\projects\\C--Work-Shop\\memory\\', label: 'Open auto-memory folder', description: '' }], memories: [], auto_memory: { enabled: true, toggleable: true } },
  list_permission_rules: { state: { rules: [{ behavior: 'allow', source: 'userSettings', editability: 'persistent', rule: 'Bash(dotnet test *)', description: { prefix: 'Any Bash command starting with ', emphasis: 'dotnet test' } }, { behavior: 'allow', source: 'projectSettings', editability: 'persistent', rule: 'Read', description: { prefix: 'Any file read' } }, { behavior: 'ask', source: 'userSettings', editability: 'persistent', rule: 'Bash(git push *)', description: { prefix: 'Any Bash command starting with ', emphasis: 'git push' } }] } },
  get_sandbox_dialog: { supported: false, unsupported_reason: 'platform' },
  get_chrome_dialog: { allowed: true, subscriber: true, installed: true, connected: false, enabled_by_default: false, urls: { install: 'https://example.com/install', reconnect: 'https://example.com/reconnect', permissions: 'https://example.com/permissions' } },
  get_status: { sections: [{ title: 'Session', rows: [{ label: 'Version', value: '2.1.353' }, { label: 'Session ID', value: '3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f' }, { label: 'Working folder', value: 'C:\\Work\\Shop' }, { label: 'Email', value: 'you@example.com' }] }, { title: 'Environment', rows: [{ label: 'Model', value: 'claude-opus-5-5' }, { label: 'MCP servers', value: '5 connected, 1 need auth' }] }] },
};
