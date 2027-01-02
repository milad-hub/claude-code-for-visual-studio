import type { Bridge, ChangePart, CliEvent, Command, GitItem, HostMessage, OtherChange, OwnAction, SessionMatch, TurnChange } from '../src/host.ts';
import { advisers, listModels, runConsult, saveOwn, stopConsult, tryAdviser } from './consult.ts';
import { at, hour, initialize, panels, server } from './replies.ts';

type Listener = (event: { data: HostMessage }) => void;
const listeners: Listener[] = [];
const emit = (message: HostMessage): void => listeners.forEach((listener) => listener({ data: structuredClone(message) }));
const later = (ms: number, work: () => void): number => window.setTimeout(work, ms);
let markets = [{ name: 'claude-plugins-official', source: 'github', repo: 'anthropics/claude-plugins-official' }, { name: 'team-tools', source: 'git', url: 'https://example.com/team/tools.git' }] as { name: string; source: string; repo?: string; url?: string }[];
const store = [{ pluginId: 'code-review@claude-plugins-official', name: 'code-review', description: 'Reviews a pull request with several checks and leaves comments on the lines that matter', marketplaceName: 'claude-plugins-official', installCount: 91234 }, { pluginId: 'feature-dev@claude-plugins-official', name: 'feature-dev', description: 'Plans, builds and reviews a feature', marketplaceName: 'claude-plugins-official', installCount: 45012 }];
let ownActions: OwnAction[] = [];
const gitItems: GitItem[] = [
  { type: 'staged', name: 'Uncommitted changes, 3 files', detail: 'Shop', text: 'Git repository: C:\\Work\\Shop\nBranch: feat/tax\n\nStaged:\nM src/OrderTotal.cs\n\nNew, not in Git yet:\nsrc/@Tax.cs\n' },
  { type: 'branch', name: 'Changes of feat/tax["1"], 2 files', detail: 'Since main', text: 'Committed since main, 1 commit:\nM src/OrderTotal.cs\n' },
  ...['Add tax once', 'Add a checkout page', 'Faster product search', 'Upgrade the build', 'Remove old styles'].map((detail, i): GitItem => ({ type: 'commit', name: `Commit ${i}a2b3c4`, detail, text: `Commit: ${i}a2b3c4\n` })),
];
let plugins = [
  { id: 'review-kit@official', version: '1.4.0', scope: 'user', enabled: true },
  { id: 'browser-tools@official', version: '0.9.2', scope: 'user', enabled: true, notes: ['Some packages it lists could not be installed.'] },
  { id: 'agents-md@builtin', version: 'unknown', scope: 'user', enabled: true, displayName: 'AGENTS.md', summary: 'AGENTS.md as project instructions', hasUserConfig: true },
  { id: 'team-lint@team-tools', version: '2.0.0', scope: 'project', enabled: true, hasUserConfig: true },
  { id: 'notes@community', version: '63a91ecadbf4', scope: 'project', enabled: false },
];
const answer = `The total was off because tax was added **twice**. I fixed it and the tests pass.

**What changed**
- \`OrderTotal.cs\` adds tax once, after the discount.
- A new test covers an order with a discount. See [OrderTotal.cs](src/OrderTotal.cs#L12).

| Order | Before | After |
|---|---|---|
| No discount | 120.00 | 120.00 |
| 10% discount | 130.00 | 108.00 |

\`\`\`csharp
var total = (price - discount) * (1 + taxRate);
\`\`\`
`;

const options = (...labels: string[]): CliEvent[] => labels.map((label) => ({ label, description: `Use ${label.toLowerCase()}` }));
const questions = { questions: [{ header: 'Storage', question: 'Where should orders be saved?', options: options('Database', 'File') }, { header: 'Tests', question: 'Which tests should I add?', multiSelect: true, options: options('Unit', 'Integration') }] };

let run = 0;
let busy = 0;
let switchOnFlag = false;
let ultracode = false;
let flagged = false;
let timers: number[] = [];
let waiting: { id: string; text: string }[] = [];
const session = '3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f';
const chats = [
  { id: session, title: 'Fix the order total', modified: Date.now() - 120_000, version: '1:1', archived: false },
  ...['Add a checkout page', 'Faster product search', 'Upgrade the build', 'Remove old styles'].map((title, i) => ({ id: `${i + 4}f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f`, title, modified: Date.now() - 90_000_000 * (i * i * 3 + 1), version: `${i + 2}:1`, archived: false })),
];
const said: SessionMatch[] = [
  { id: chats[1]!.id, message: 'h1', text: 'The total was off because tax was added twice. I fixed it and the tests pass.', count: 3 },
  { id: chats[3]!.id, message: 'u1', text: '…and after the upgrade the build adds the tax rate from the settings file. Check that the tax is added only once, also for an order with a discount and for one that…', count: 1 },
];
let searching = 0;
const trees: Record<string, { tree: string; gone?: boolean }> = { [chats[2]!.id]: { tree: 'new-search' }, [chats[4]!.id]: { tree: 'old-styles', gone: true } };
const inTree = (tree: string, resume = ''): void => {
  timers.forEach(clearTimeout);
  emit({ kind: 'state', folder: `C:\\Work\\Shop${tree && `\\.claude\\worktrees\\${tree}`}`, trusted: true, installed: true, solution: 'Shop', resume, tree, treeShown: !tree });
};
const listed = (archived: boolean): void => emit({ kind: 'sessions', archived, items: (location.hash.includes('fresh') ? [] : chats).filter((s) => s.archived === archived).map(({ id, title, modified, version }) => ({ id, title, modified, version, ...(location.hash.includes('trees') ? trees[id] : {}) })) });
const cli = (event: CliEvent): void => emit({ kind: 'cli', run, event });
const unnoticed = new Map<string, { server: CliEvent; asked: number }>();
const reply = (id: string, response: unknown): void => cli({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
const tool = (id: string, name: string, input: unknown): void => cli({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
const output = (id: string, content: string, result?: unknown): void => cli({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content }] }, tool_use_result: result });

const read = (item: { id: string; text: string }): void => cli({ type: 'user', isReplay: true, uuid: item.id, message: { content: [{ type: 'text', text: item.text }] } });

function readWaiting(): boolean {
  const next = waiting.filter((m) => !m.text.startsWith('/'));
  waiting = waiting.filter((m) => m.text.startsWith('/'));
  next.forEach(read);
  return next.length > 0;
}

function runWaiting(): void {
  if (readWaiting()) return work();
  const command = waiting.shift();
  if (!command) return;
  busy = 1;
  timers.push(
    later(1200, () => {
      cli({ type: 'assistant', uuid: `c${Date.now()}`, message: { content: [{ type: 'text', text: `Output of ${command.text}` }] } });
      read(command);
      cli({ type: 'result', subtype: 'success' });
      busy = 0;
      runWaiting();
    }),
  );
}

function finish(): void {
  const started = Date.now();
  const words = answer.split(/(?<= )/);
  cli({ type: 'stream_event', event: { type: 'message_start', message: { id: 'm1' } } });
  cli({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'text' } } });
  words.forEach((text, i) => timers.push(later(i * 12, () => cli({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { text } } }))));
  timers.push(
    later(words.length * 12 + 50, () => {
      cli({ type: 'assistant', uuid: `a${started}`, message: { content: [{ type: 'text', text: answer }], usage: { cache_creation: { ephemeral_1h_input_tokens: 10 } } } });
      cli({ type: 'result', subtype: 'success', terminal_reason: 'completed', duration_ms: 64_200, usage: { input_tokens: 6, cache_creation_input_tokens: 8198, cache_read_input_tokens: 61_458, output_tokens: 1234 } });
      busy = 0;
      if (waiting.length) runWaiting();
      else later(400, () => busy || cli({ type: 'prompt_suggestion', suggestion: 'run the tests again' }));
    }),
  );
}

function work(): void {
  busy = 1;
  cli({ type: 'system', subtype: 'init', session_id: session });
  cli({ type: 'stream_event', event: { type: 'message_start', message: { id: 'm0' } } });
  cli({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'thinking' } } });
  timers.push(
    later(900, () => {
      cli({ type: 'assistant', message: { content: [{ type: 'thinking', thinking: '' }] } });
      tool('t1', 'Bash', { command: 'dotnet test', description: 'Run the order tests' });
    }),
    later(1500, () => {
      output('t1', Array.from({ length: 24 }, (_, i) => `Passed test ${i + 1}`).join('\n'));
      tool('t2', 'Edit', { file_path: 'src/OrderTotal.cs', old_string: 'a', new_string: 'b' });
      cli({ type: 'control_request', request_id: 'p1', request: { subtype: 'can_use_tool', tool_name: 'Edit', input: location.hash.includes('parts') ? threeParts : { file_path: 'src/OrderTotal.cs', old_string: 'var total = price * (1 + taxRate) - discount;\nreturn total * (1 + taxRate);', new_string: 'return (price - discount) * (1 + taxRate);' }, permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] } });
    }),
  );
}

let lines = 0;
const event = (subtype: string, more: CliEvent): void => cli({ type: 'system', subtype, ...more });
const live = (...ids: string[]): void => event('background_tasks_changed', { tasks: ids.map((id) => ({ task_id: id, task_type: id === 'a1' ? 'local_agent' : 'local_bash', description: id, ambient: id === 'w1' })) });
function runTasks(): void {
  busy = 1;
  lines = 0;
  cli({ type: 'system', subtype: 'init', session_id: session });
  tool('b1', 'Bash', { command: 'dotnet watch test --project tests/Shop.Tests', description: 'Watch the tests', run_in_background: true });
  event('task_started', { task_id: 'b1', tool_use_id: 'b1', task_type: 'local_bash', description: 'Watch the tests', is_backgrounded: true });
  event('task_started', { task_id: 'w1', task_type: 'monitor', description: 'Watcher', is_backgrounded: true, ambient: true });
  live('b1', 'w1');
  output('b1', 'Command running in background with ID: b1');
  tool('g1', 'Agent', { description: 'Find every tax rule', prompt: 'List every place that adds tax.', subagent_type: 'Explore' });
  event('task_started', { task_id: 'a1', tool_use_id: 'g1', task_type: 'local_agent', subagent_type: 'Explore', description: 'Find every tax rule', prompt: 'List every place that adds tax.', is_backgrounded: false });
  timers.push(
    later(600, () => event('task_progress', { task_id: 'a1', tool_use_id: 'g1', description: 'Reading OrderTotal.cs', usage: { total_tokens: 12_400, tool_uses: 3, duration_ms: 600 } })),
    later(6000, () => {
      output('g1', 'Two places add tax.');
      event('task_notification', { task_id: 'a1', tool_use_id: 'g1', status: 'completed', summary: 'Two places add tax.', usage: { total_tokens: 15_000, tool_uses: 5, duration_ms: 6000 } });
      finish();
    }),
  );
}

const commandText = ['cat > notes.txt <<EOF', 'one', 'two', 'three', 'four', 'five', 'EOF', 'dotnet test tests/Shop.Tests --logger "console;verbosity=normal" --results-directory artifacts/results --collect "XPlat Code Coverage" | tail -20'].join('\n');
function runSteps(): void {
  busy = 1;
  const part = (more: CliEvent): void => cli({ type: 'stream_event', event: more });
  cli({ type: 'system', subtype: 'init', session_id: session });
  part({ type: 'message_start', message: { id: 's0' } });
  part({ type: 'content_block_start', index: 0, content_block: { type: 'thinking' } });
  event('thinking_tokens', { estimated_tokens: 61 });
  const json = JSON.stringify({ command: commandText, description: 'Write notes and test' });
  timers.push(
    later(500, () => {
      part({ type: 'content_block_stop', index: 0 });
      part({ type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'c1', name: 'Bash' } });
      for (let i = 0; i < json.length; i += 7) part({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: json.slice(i, i + 7) } });
    }),
    later(1200, () => {
      tool('c1', 'Bash', { command: commandText, description: 'Write notes and test' });
      output('c1', Array.from({ length: 14 }, (_, i) => `Passed test ${i + 1}`).join('\n'));
      tool('c2', 'Bash', { command: 'git commit -q -m "First"', description: 'Commit' });
      cli({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'c2', is_error: true, content: 'Exit code 128\nAuthor identity unknown\n\nfatal: unable to auto-detect email address' }] } });
      tool('c3', 'PowerShell', { command: 'dotnet watch test', description: 'Watch the tests' });
      event('task_started', { task_id: 'k3', tool_use_id: 'c3', task_type: 'local_bash', description: 'Watch the tests', is_backgrounded: false });
    }),
  );
}

function runDiffs(): void {
  cli({ type: 'system', subtype: 'init', session_id: session });
  const edited = (id: string, path: string, patch: unknown[]): void => {
    tool(id, 'Edit', { file_path: path, old_string: 'a', new_string: 'b' });
    output(id, 'Updated', { structuredPatch: patch });
  };
  edited('d1', 'C:\\Work\\Shop\\docs\\guide\\plan.md', [{ oldStart: 437, newStart: 437, lines: [' for a changed project only when its `<W>/artifacts/obj/<test project>/project.assets.json` lists the package as a project and not as a copy', '-`"type": "project"`; `"type": "package"` is a published copy, not the branch: the cases it would cover are NOT RUN', '+`"type": "project"`: searched, never read whole (it runs to megabytes): `rg -A3 "<project name>/" "<file>"`, or', '+the Grep tool with that pattern; `"type": "package"` is a published copy, not the branch: the cases it would cover are NOT RUN', ' with that reason'] }]);
  edited('d2', 'C:\\Users\\Sam\\tools\\selftest.js', [{ oldStart: 48, newStart: 48, lines: [" same('report.js', (t) => t.replace(/x/, ''));", "+same('items.mjs');", "+ok('same in both', read(first) === read(second));", ' const contrast = "rules";'] }]);
  edited('d3', 'C:\\Work\\Shop\\OrderTotal.cs', [{ oldStart: 11, newStart: 11, lines: [' {', '-    var total = price * (1 + taxRate) - discount;', '+    var total = (price - discount) * (1 + taxRate);', ...Array.from({ length: 12 }, (_, i) => `+    Log("step ${i + 1}");`), '     return total;', ' }'] }]);
  tool('d4', 'Write', { file_path: 'C:\\Work\\Shop\\notes\\todo.md', content: Array.from({ length: 30 }, (_, i) => `Note ${i + 1}`).join('\n') });
  output('d4', 'Created');
  cli({ type: 'result', subtype: 'success', terminal_reason: 'completed' });
}

function longHistory(): CliEvent[] {
  const at = (days: number, minutes = 0): string => new Date(new Date().setHours(12, 0, 0, 0) - days * 86_400_000 + minutes * 60_000).toISOString();
  const ask = (text: string, days: number, more: object = {}): CliEvent => ({ type: 'user', uuid: `u-${text}`, timestamp: at(days), message: { content: text }, ...more }) as CliEvent;
  const say = (text: string, days: number): CliEvent => ({ type: 'assistant', uuid: `a-${text}`, timestamp: at(days), message: { content: [{ type: 'text', text }] } }) as CliEvent;
  const use = (id: string, name: string, input: unknown, content: string, result?: unknown): CliEvent[] => [{ type: 'assistant', timestamp: at(2), message: { content: [{ type: 'tool_use', id, name, input }] } }, { type: 'user', timestamp: at(2), message: { content: [{ type: 'tool_result', tool_use_id: id, content }] }, toolUseResult: result }] as CliEvent[];
  return [
    ask('oldest question', 9), say('Oldest answer', 9), ask('old question', 5), say('Old answer', 5),
    { type: 'system', subtype: 'compact_boundary', timestamp: at(5, 5), compactMetadata: { trigger: 'manual', preTokens: 146_200 } } as CliEvent,
    { type: 'user', isCompactSummary: true, timestamp: at(5), message: { content: 'This session is being continued from a previous conversation.\n\n**Goal:** fix the total' } } as CliEvent,
    ask('<command-name>/compact</command-name><command-message>compact</command-message><command-args></command-args>', 5), ask('<local-command-stdout>Compacted</local-command-stdout>', 5),
    ask('<command-name>/review</command-name><command-args>staged</command-args>', 2),
    { type: 'assistant', uuid: 'th1', timestamp: at(2), thinkingDurationMs: 28_400, thinkingDisplay: 'updates', message: { content: [{ type: 'thinking', thinking: 'The tests fail, so I am fixing `Total` first.' }] } } as CliEvent,
    ...use('h1', 'Read', { file_path: 'C:\\Work\\Shop\\src\\OrderTotal.cs', offset: 25, limit: 40 }, 'x\ny'),
    ...use('h2', 'Grep', { pattern: '^## (0|11)', path: 'C:\\Work\\Shop\\docs\\guide.md', output_mode: 'content' }, '1: a\n2: b', { mode: 'content', numFiles: 0, filenames: [], content: '', numLines: 2 }),
    ...use('h3', 'mcp__azure-devops-ado__wit_work_item', { action: 'get', id: 15065 }, JSON.stringify({ id: 15065, fields: { title: 'Total is wrong', state: 'Active', area: 'Shop' }, rev: 3 })),
    ...use('h4', 'mcp__plugin_notes_notes__add_note', { text: '**Reviewed** one report and wrote all of it down' }, 'Saved **one** note with `total`'),
    ...use('h5', 'Agent', { description: 'Read the docs', prompt: 'Fetch the page.\nQuote <b>exact</b> text.', subagent_type: 'general-purpose' }, 'It says **yes**.'),
    ...use('h6', 'WebFetch', { url: 'https://example.com/docs', prompt: 'Read' }, 'Page text'),
    ...use('h7', 'AskUserQuestion', { questions: [{ question: 'Which edits?', multiSelect: true, options: [{ label: 'First', description: 'One' }, { label: 'Second' }] }] }, 'ok', { questions: [], answers: { 'Which edits?': 'do what is best' } }),
    say('Newest answer', 2),
  ];
}

function pause(): void {
  busy = 1;
  cli({ type: 'system', subtype: 'init', session_id: session });
  cli({ type: 'assistant', uuid: 'flagged-part', message: { content: [{ type: 'text', text: 'Partial reply' }] } });
  cli({ type: 'control_request', request_id: 'd1', request: { subtype: 'request_user_dialog', dialog_kind: 'refusal_fallback_prompt', payload: { originalModel: 'claude-opus-5-5', fallbackModel: 'claude-opus-5', retractedMessageUuids: ['flagged-part'] } } });
}

function switched(): void {
  cli({ type: 'system', subtype: 'model_refusal_fallback', direction: 'retry', original_model: 'claude-opus-5-5', fallback_model: 'claude-opus-5', content: 'Switched to Opus 5 for this message.', retracted_message_uuids: ['flagged-part'] });
  finish();
}

const refused = "Nothing was sent: this session can't continue on your current sign-in. To keep your current sign-in, start a new session, or run /fork to continue in a copy.";
let updated = false;
let moved = false;
const part = (oldStart: number, newStart: number, ...lines: string[]): ChangePart => ({ oldStart, newStart, lines, more: 0, undone: false });
const testLines = ['public class OrderTotalTests', '{', '    [Fact]', '    public void Tax_is_added_once() =>', '        Assert.Equal(108m, new OrderTotal(100, 10).Total);'];
const otherFiles: OtherChange[] = [
  {
    path: 'C:\\Work\\Shop\\src\\Shop.csproj',
    subagent: false,
    created: false,
    deleted: false,
    added: 1,
    removed: 1,
    parts: [part(4, 4, '   <PropertyGroup>', '-    <Version>1.4.0</Version>', '+    <Version>1.5.0</Version>', '   </PropertyGroup>')],
  },
  { path: 'C:\\Work\\Shop\\docs\\old.md', subagent: false, created: false, deleted: true, added: 0, removed: 2, parts: [part(1, 0, '-# Old notes', '-Nothing here.')] },
  { path: 'C:\\Work\\Shop\\src\\Rates.cs', subagent: true, created: false, deleted: false, added: 0, removed: 0, parts: [] },
];
const turnFiles: TurnChange[] = [
  {
    path: 'C:\\Work\\Shop\\src\\OrderTotal.cs',
    added: 2,
    removed: 3,
    created: false,
    note: '',
    parts: [
      part(11, 11, ' {', '-    var total = price * (1 + taxRate);', '-    return total * (1 + taxRate);', '+    return (price - discount) * (1 + taxRate);', ' }'),
      part(27, 26, ' public decimal Discount(decimal price)', '-    => price * 0.1m;', '+    => price > 100 ? price * 0.1m : 0;', ' '),
    ],
  },
  { path: 'C:\\Work\\Shop\\src\\Tax.cs', added: 1, removed: 0, created: false, note: '', parts: [part(3, 3, ' public static class Tax', ' {', '+    public const decimal Rate = 0.08m;', ' }')] },
  {
    path: 'C:\\Work\\Shop\\tests\\OrderTotalTests.cs',
    added: 24,
    removed: 0,
    created: true,
    note: '',
    parts: [part(1, 1, ...testLines.map((line) => `+${line}`), ...Array.from({ length: 19 }, (_, i) => `+    // case ${i + 1}`))],
  },
  { path: 'C:\\Work\\Shop\\data\\prices.json', added: 1, removed: 1, created: false, note: 'too large', parts: [] },
];
const threeParts = { file_path: 'src/OrderTotal.cs', old_string: 'var price = 1;\nvar rate = 2;\nvar tax = 3;\nvar total = 4;\nreturn total;', new_string: 'var price = 10;\nvar rate = 2;\nvar tax = 30;\nvar total = 4;\nLog(total);\nreturn total;', replace_all: location.hash.includes('all') };
function handle(command: Command): void {
  switch (command.kind) {
    case 'ready':
      emit({ kind: 'about', host: 'Community 17.14.5' });
      emit({ kind: 'place', editor: false, docked: true });
      emit({ kind: 'state', folder: 'C:\\Work\\Shop', trusted: !location.hash.includes('trust'), installed: !location.hash.includes('missing'), ...(location.hash.includes('restore') ? { resume: chats[1]?.id } : {}), solution: 'Shop' });
      break;
    case 'newWorktree':
      if (command.name === 'taken') setTimeout(() => emit({ kind: 'worktreeFailed', text: 'Error creating worktree: the branch is in use' }), 100);
      else setTimeout(() => inTree(command.name), 400);
      break;
    case 'openElsewhere':
      inTree(trees[command.id]?.tree ?? '', command.id);
      break;
    case 'leaveWorktree':
    case 'removeWorktree':
      inTree('');
      break;
    case 'worktreeWork':
      emit({ kind: 'worktreeWork', files: location.hash.includes('clean') ? 0 : 3, commits: 2, branch: 'worktree-tax-fix' });
      break;
    case 'trust':
      emit({ kind: 'state', folder: 'C:\\Work\\Shop', trusted: true, installed: true });
      break;
    case 'start':
      run++;
      timers.forEach(clearTimeout);
      timers = [];
      waiting = [];
      busy = 0;
      emit({ kind: 'started', run });
      reply('initialize-1', { ...initialize, remote_control_available: !location.hash.includes('no-remote'), remote_control_auto_enable: location.hash.includes('always-remote') });
      reply('settings-1', { applied: { model: 'claude-opus-5-5', effort: command.effort ?? 'high', ultracode, ultracodeAvailable: true }, switchOnFlag: command.switchOnFlag ?? switchOnFlag });
      break;
    case 'setUltracode':
      ultracode = command.on;
      reply('setUltracode-1', {});
      break;
    case 'setSwitchOnFlag':
      switchOnFlag = command.on;
      reply('setSwitchOnFlag-1', {});
      break;
    case 'liveOutput':
      reply('liveOutput-1', { task_id: command.id, output: 'Building…\nPassed test 1\n', total_bytes: 20, truncated: false });
      break;
    case 'moveChat':
      emit({ kind: 'place', editor: command.editor, docked: !command.editor });
      break;
    case 'moveToBackground':
      later(100, () => {
        live('k3');
        event('task_updated', { task_id: 'k3', patch: { is_backgrounded: true } });
        reply('moveToBackground-1', { backgrounded: true });
        output('c3', 'Command was manually backgrounded by user with ID: k3. Output is being written to: C:\\Temp\\k3.output.\nSession cwd remains C:\\Work\\Shop; directory changes made by the backgrounded command do not apply to subsequent commands.', { backgroundTaskId: 'k3', backgroundedByUser: true });
        cli({ type: 'result', subtype: 'success', terminal_reason: 'completed' });
        busy = 0;
        later(2500, () => {
          event('task_updated', { task_id: 'k3', patch: { status: 'completed' } });
          event('task_notification', { task_id: 'k3', tool_use_id: 'c3', status: 'completed', summary: 'Background command "Watch the tests" completed (exit code 0)', duration_ms: 4000 });
          live();
          busy = 1;
          finish();
        });
      });
      break;
    case 'taskOutput':
      lines++;
      reply('taskOutput-1', { task_id: command.id, output: lines < 3 ? '' : Array.from({ length: lines * 12 }, (_, i) => `Passed test ${i + 1}`).join('\n'), total_bytes: 9000, truncated: lines > 4 });
      break;
    case 'stopTask':
      reply('stopTask-1', {});
      later(500, () => {
        event('task_updated', { task_id: command.id, patch: { status: 'killed' } });
        live('w1');
        event('task_notification', { task_id: command.id, tool_use_id: command.id, status: 'stopped', summary: 'Background command "Watch the tests" was stopped', duration_ms: 9000 });
      });
      break;
    case 'cancelQueued': {
      const kept = waiting.filter((m) => m.id !== command.id);
      const cancelled = kept.length < waiting.length;
      waiting = kept;
      reply('cancelQueued-1', { cancelled, message_uuid: command.id });
      break;
    }
    case 'send':
      if (busy) {
        if (command.now) {
          timers.forEach(clearTimeout);
          waiting.unshift(command);
          cli({ type: 'result', subtype: 'success', terminal_reason: 'aborted_tools' });
          later(200, runWaiting);
        } else waiting.push(command);
        break;
      }
      if (command.text.startsWith('refuse')) {
        cli({ type: 'system', subtype: 'init', session_id: session });
        cli({ type: 'assistant', uuid: 'refused', error: 'invalid_request', message: { model: '<synthetic>', content: [{ type: 'text', text: refused }] } });
        cli({ type: 'result', subtype: 'success', is_error: true, result: refused });
        break;
      }
      if (command.consult) {
        busy = 1;
        cli({ type: 'system', subtype: 'init', session_id: session });
        runConsult(emit, cli, command.consult, command.text, command.images?.length ?? 0, finish);
        break;
      }
      flagged = command.text.startsWith('flag');
      if (flagged) pause();
      else if (command.text.startsWith('tasks')) runTasks();
      else if (command.text.startsWith('steps')) runSteps();
      else if (command.text.startsWith('diffs')) runDiffs();
      else if (command.text.startsWith('ask')) {
        busy = 1;
        tool('t9', 'AskUserQuestion', questions);
        cli({ type: 'control_request', request_id: 'q1', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', tool_use_id: 't9', input: questions } });
      } else if (command.text.startsWith('plan')) {
        busy = 1;
        tool('t7', 'EnterPlanMode', {});
        output('t7', 'Entered plan mode');
        tool('t8', 'ExitPlanMode', {});
        cli({ type: 'control_request', request_id: 'q2', request: { subtype: 'can_use_tool', tool_name: 'ExitPlanMode', tool_use_id: 't8', input: { plan: '# Add tax once\n\n1. Fix the total\n2. Add a test' } } });
      } else work();
      break;
    case 'answer':
      if (command.id.startsWith('own-')) break;
      if (command.allow && location.hash.includes('moved') && !moved) {
        moved = true;
        later(300, () => emit({ kind: 'answered', id: command.id, problem: 'OrderTotal.cs changed after this proposal opened, so nothing was written.' }));
        break;
      }
      if (command.allow) emit({ kind: 'answered', id: command.id });
      if (flagged) {
        flagged = false;
        if (command.choice === 'retry_fallback') switched();
        else cli({ type: 'result', subtype: 'success', terminal_reason: 'completed' });
        break;
      }
      if (command.id === 'q1') output('t9', command.allow ? 'Answered' : 'Skipped', { ...questions, answers: command.answers });
      else if (command.id === 'q2') output('t8', 'Approved');
      else if (command.allow) output('t2', 'Updated', { structuredPatch: [{ oldStart: 11, newStart: 11, lines: [' {', '-    var total = price * (1 + taxRate) - discount;', '-    return total * (1 + taxRate);', '+    return (price - discount) * (1 + taxRate);', ' }'] }] });
      if (command.allow && readWaiting()) work();
      else finish();
      break;
    case 'interrupt':
      if (!busy) break;
      timers.forEach(clearTimeout);
      reply('interrupt-1', { still_queued: [], cancelled: waiting.map((m) => m.id) });
      waiting = [];
      cli({ type: 'user', message: { content: [{ type: 'text', text: '[Request interrupted by user]' }] } });
      cli({ type: 'result', subtype: 'error_during_execution', is_error: true, terminal_reason: 'aborted_streaming' });
      busy = 0;
      break;
    case 'rewindPreview':
      reply('rewindPreview-1', { canRewind: true, filesChanged: ['C:\\Work\\Shop\\src\\OrderTotal.cs'], insertions: 2, deletions: 1 });
      break;
    case 'rewindFiles':
      reply('rewindFiles-1', { canRewind: true, skippedLinks: 0 });
      break;
    case 'settings':
      reply('settings-2', { applied: { model: 'claude-opus-5', ultracode, ultracodeAvailable: true }, switchOnFlag, outputStyle: initialize.output_style });
      break;
    case 'usage':
      if (location.hash.includes('credits')) {
        const share = (name: string, pct: number): object => ({ name, pct });
        reply('usage-3', { session: {}, rate_limits_available: true, rate_limits: { limits: [{ kind: 'session', percent: 23, resets_at: at(3.6 * hour), severity: 'normal' }, { kind: 'weekly_all', percent: 16, resets_at: at(109 * hour), severity: 'normal' }], extra_usage: { is_enabled: true, shows_credits: true, monthly_limit: 1500, used_credits: 23, utilization: 1.5, currency: 'GBP' } }, behaviors: command.full ? { day: { recommendations: [], skills: ['a', 'b', 'c', 'd', 'e'].map((n, i) => share(n, 11 - i)), mcp_servers: ['x', 'y', 'z'].map((n, i) => share(n, 3 - i)) }, week: {} } : null });
        break;
      }
      reply('usage-1', { session: { total_lines_added: 14_000, total_lines_removed: 463 }, rate_limits_available: true, rate_limits: { limits: [{ kind: 'session', percent: 10, resets_at: at(2.4 * hour), severity: 'normal' }, { kind: 'weekly_all', percent: 79, resets_at: at(26 * hour), severity: 'warning' }], extra_usage: { shows_credits: true, disabled_reason: 'out_of_credits', decimal_places: 2, currency: 'USD' } }, behaviors: { day: { recommendations: [{ key: 'long_context', pct: 83, title: 'Start fresh when you switch tasks', detail: 'run /clear' }, { key: 'always_on_context', pct: 22, title: "Turn off skills you don't use", detail: '24k tokens per request' }], fix: { keys: ['always_on_context'], messages: ['Find the skills I have not used in the last month and turn them off in my settings.'] }, skills: [{ name: 'review', pct: 2 }], mcp_servers: [{ name: 'playwright', pct: 3 }] }, week: { recommendations: [{ key: 'long_context', pct: 84, title: 'Start fresh when you switch tasks', detail: 'run /clear' }], skills: [], mcp_servers: [{ name: 'github', pct: 3 }] } } });
      break;
    case 'panel':
      if (command.name in panels) reply(`${command.name}-1`, panels[command.name]);
      if (command.name === 'mcp_status') emit({ kind: 'mcpProblems', items: [{ name: 'wiki', scope: 'project', text: 'It has an address but no "type". Add "type": "http".' }, { name: 'github', scope: 'user', text: 'It has no "url".' }] });
      break;
    case 'mcpReconnect':
    case 'mcpToggle':
      if (command.kind === 'mcpToggle') ((panels.mcp_status as CliEvent).mcpServers as CliEvent[]).forEach((s) => s.name === command.name && (s.status = command.on ? 'connected' : 'disabled'));
      if (command.kind === 'mcpReconnect' && unnoticed.has(command.name)) {
        const { server: added, asked } = unnoticed.get(command.name)!;
        unnoticed.set(command.name, { server: added, asked: asked + 1 });
        if (asked < 2) {
          later(50, () => cli({ type: 'control_response', response: { subtype: 'error', request_id: 'mcpReconnect-1', error: `Server not found: ${command.name}` } }));
          break;
        }
        unnoticed.delete(command.name);
        ((panels.mcp_status as CliEvent).mcpServers as CliEvent[]).push(added);
      }
      later(300, () => reply(`${command.kind}-1`, {}));
      break;
    case 'plugins':
      later(200, () => emit({ kind: 'plugins', items: plugins, markets }));
      break;
    case 'pluginSearch': {
      const hits = store.filter((p) => `${p.name} ${p.description}`.toLowerCase().includes(command.query));
      later(100, () => emit({ kind: 'pluginResults', query: command.query, total: hits.length + 200, items: hits }));
      break;
    }
    case 'pluginOptions':
      later(50, () => emit({ kind: 'pluginOptions', name: command.name, options: { displayName: 'Notes', schema: { mode: { title: 'Mode', description: 'How it works' }, token: { title: 'Token', sensitive: true, required: true }, folder: { title: 'Folder' } }, inputs: { mode: 'fast', token: '', folder: 'docs' }, choices: { mode: ['fast', 'safe'] }, configured: ['token'] } }));
      break;
    case 'setPluginOptions':
      emit({ kind: 'saved', request: command.request, change: command.kind, panel: 'plugins', name: command.name });
      break;
    case 'pluginChange': {
      const { action, name, scope } = command;
      const fail = name === 'bad/source';
      later(400, () => {
        if (action === 'enable' || action === 'disable') plugins = plugins.map((p) => (p.id === name ? { ...p, enabled: action === 'enable', projectEnabled: p.scope === 'project' && scope === 'local' } : p));
        if (action === 'uninstall') plugins = plugins.filter((p) => p.id !== name);
        if (action === 'install') plugins = [{ id: name, version: '1.0.0', scope, enabled: true } as (typeof plugins)[number], ...plugins];
        if (action === 'addMarket' && !fail) markets.push({ name: name.split('/').pop()!, source: 'github', repo: name });
        if (action === 'removeMarket') markets = markets.filter((m) => m.name !== name);
        emit({ kind: 'saved', request: command.request, change: command.kind, panel: 'plugins', name, ...(fail ? { error: 'Repository not found.' } : {}) });
      });
      break;
    }
    case 'addRule':
    case 'removeRule': {
      const state = (panels.list_permission_rules as CliEvent).state as { rules: CliEvent[] };
      if (command.kind === 'addRule' && command.rule === 'bad rule') {
        emit({ kind: 'saved', request: command.request, change: command.kind, panel: 'list_permission_rules', name: null, error: 'Write a rule as Tool or Tool(pattern).' });
        break;
      }
      state.rules = state.rules.filter((r) => r.rule !== command.rule || r.behavior !== command.behavior);
      if (command.kind === 'addRule') state.rules.push({ behavior: command.behavior, source: command.source, rule: command.rule, editability: 'persistent' });
      emit({ kind: 'saved', request: command.request, change: command.kind, panel: 'list_permission_rules', name: null });
      break;
    }
    case 'setSkill':
      ((panels.get_skills_dialog as CliEvent).skills as CliEvent[]).forEach((s) => s.name === command.name && (s.state = command.value));
      emit({ kind: 'saved', request: command.request, change: command.kind, panel: 'get_skills_dialog', name: null });
      break;
    case 'saveHook':
    case 'removeHook': {
      const listing = panels.get_hooks_listing as { hooks: CliEvent[] };
      const old = command.kind === 'saveHook' ? command.oldHook : command.hook;
      const next = command.kind === 'saveHook' ? { event: command.event, matcher: command.matcher, source: command.source, sourceLabel: 'Local settings', type: command.hook.type, displayText: command.hook.command ?? command.hook.url ?? command.hook.prompt, editable: { matcher: command.matcher, config: command.hook } } : null;
      listing.hooks = [...listing.hooks.filter((x) => !old || JSON.stringify(x.editable?.config) !== JSON.stringify(old)), ...(next ? [next] : [])];
      emit({ kind: 'saved', request: command.request, change: command.kind, panel: 'get_hooks_listing', name: null });
      break;
    }
    case 'ownActions':
      emit({ kind: 'ownActions', items: ownActions });
      break;
    case 'saveOwnActions': {
      const error = command.items.some((item) => !item.name) ? 'Give the action a name of up to 40 characters.' : undefined;
      if (!error) ownActions = command.items;
      emit({ kind: 'saved', request: command.request, change: command.kind, panel: 'own_actions', name: null, ...(error ? { error } : {}) });
      break;
    }
    case 'addStyle':
      initialize.available_output_styles = [...((initialize.available_output_styles as string[]) ?? []), command.name];
      initialize.output_style = command.name;
      emit({ kind: 'saved', request: command.request, change: command.kind, panel: 'output_style', name: command.name });
      break;
    case 'checkSetup': {
      const bad = location.hash.includes('setup');
      const claude = { claude: 'C:\\Users\\you\\.local\\bin\\claude.exe', version: '2.1.358', signedIn: !location.hash.includes('signed-out'), days: bad ? 1 : 24, ...(bad && { key: 'ANTHROPIC_API_KEY' }) };
      const missing = location.hash.includes('missing');
      later(120, () => emit({ kind: 'setup', others: bad ? ['C:\\Users\\you\\AppData\\Roaming\\npm\\claude.cmd'] : [], git: !bad, ...(missing ? { claude: null } : claude) }));
      break;
    }
    case 'checkUpdate':
      if (location.hash.includes('update')) emit({ kind: 'update', current: updated ? '2.1.354' : '2.1.348', newer: updated ? null : '2.1.354' });
      break;
    case 'remoteOff':
      if (location.hash.includes('slow')) return;
      if (!location.hash.includes('stays')) return reply('remoteOff-1', {});
      return cli({ type: 'control_response', response: { subtype: 'error', request_id: 'remoteOff-1', error: 'No answer from the server' } });
    case 'remoteOn':
      if (location.hash.includes('slow')) return;
      if (location.hash.includes('fails')) return cli({ type: 'control_response', response: { subtype: 'error', request_id: 'remoteOn-1', error: 'Session creation failed' } });
      later(400, () => {
        reply('remoteOn-1', { session_url: 'https://claude.ai/code/session_demo' });
        cli({ type: 'system', subtype: 'bridge_state', state: 'connected' });
      });
      break;
    case 'setRemoteAlways':
      emit({ kind: 'saved', request: command.request, change: command.kind, panel: 'remote_control', name: null });
      break;
    case 'remoteControl':
      emit({ kind: 'handedOff', id: command.id });
      break;
    case 'openTerminal':
      if (command.update) later(1500, () => (updated = true));
      break;
    case 'setAutoMemory':
      ((panels.get_memory_dialog as CliEvent).auto_memory as CliEvent).enabled = command.on;
      emit({ kind: 'saved', request: command.request, change: command.kind, panel: 'get_memory_dialog', name: null });
      break;
    case 'addMcp':
      unnoticed.set(command.name, { server: server(command.name, command.scope, 'connected', command.transport), asked: 0 });
      later(300, () => emit({ kind: 'saved', request: command.request, change: command.kind, panel: 'mcp_status', name: command.name }));
      break;
    case 'removeMcp':
      later(300, () => emit({ kind: 'saved', request: command.request, change: command.kind, panel: 'mcp_status', name: command.name }));
      break;
    case 'setOutputStyle':
      initialize.output_style = command.value;
      reply('setOutputStyle-1', {});
      break;
    case 'context':
      reply('context-1', { percentage: 14, totalTokens: 143_000, rawMaxTokens: 1_000_000, categories: [['System prompt', 3094], ['System tools', 28_241], ['MCP tools (deferred)', 5000, 'deferred'], ['Custom agents', 2700], ['Memory files', 3420], ['Skills', 9949], ['Messages', 98_296], ['Autocompact buffer', 33_000, 'buffer'], ['Free space', 821_300, 'free']].map(([name, tokens, kind = 'used']) => ({ id: String(name).toLowerCase().replace(/ /g, '_'), name, tokens, kind })), memoryFiles: [{ path: 'C:\\Users\\you\\.claude\\CLAUDE.md', type: 'User', tokens: 3400 }], agents: ['reviewer', 'planner', 'tester', 'explorer', 'writer', 'fixer', 'linter'].map((agentType, i) => ({ agentType, tokens: 100 + i * 10 })) });
      break;
    case 'listSessions':
      listed(!!command.archived);
      break;
    case 'searchSessions': {
      clearTimeout(searching);
      const { archived, query } = command;
      const texts = said.filter(({ text }) => query && text.toLowerCase().includes(query.toLowerCase()));
      const step = (left: number): void => {
        const item = texts[4 - left] ?? null;
        emit({ kind: 'sessionMatch', query, archived, left, item });
        if (left) searching = later(location.hash.includes('slow') ? 1500 : 60, () => step(left - 1));
      };
      if (query) searching = later(60, () => step(4));
      break;
    }
    case 'attach':
      emit({ kind: 'attached', files: [{ name: 'screenshot.jpg', path: 'C:\\Users\\you\\Pictures\\screenshot.jpg', mediaType: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAKCAIAAAAy3EnLAAAAHUlEQVR4nGPQsMkjCTHQV8O9qgCsaFhr0KBFsAIAaYiksTFdeAIAAAAASUVORK5CYII=' }, { name: 'rules.pdf', path: 'D:\\Company docs\\rules.pdf', mediaType: 'application/pdf', data: 'JVBERi0=' }, { name: 'orders.xlsx', path: 'E:\\100% done\\orders.xlsx' }] });
      break;
    case 'sessionAction': {
      const failed = command.items.filter((i) => i.id === session && command.action !== 'rename').map((i) => ({ id: i.id, text: 'This session is open in a chat. Close it there first.' }));
      const done = command.items.map((i) => i.id).filter((id) => !failed.some((f) => f.id === id));
      for (const item of chats.filter((s) => done.includes(s.id)))
        if (command.action === 'rename') item.title = command.title ?? '';
        else if (command.action === 'delete') chats.splice(chats.indexOf(item), 1);
        else item.archived = command.action === 'archive';
      listed(command.archived);
      emit({ kind: 'sessionDone', action: command.action, done, failed });
      break;
    }
    case 'importSessions':
      listed(false);
      emit({ kind: 'sessionDone', action: 'import', done: ['a'], failed: [{ id: 'notes.jsonl', text: 'its name is not a session ID' }] });
      break;
    case 'exportSession':
      emit({ kind: 'sessionDone', action: 'export', done: [command.id], failed: [] });
      break;
    case 'changes': {
      const one = [{ path: 'C:\\Work\\Shop\\src\\OrderTotal.cs', added: 1, removed: 2 }];
      emit({ kind: 'changes', id: command.id, items: location.hash.includes('one') ? one : [...one, { path: 'C:\\Work\\Shop\\tests\\OrderTotalTests.cs', added: 24, removed: 0 }] });
      break;
    }
    case 'turnChanges':
      emit({ kind: 'turnChanges', id: command.id, prompt: command.prompt, items: turnFiles, others: otherFiles });
      break;
    case 'undoChange': {
      const file = turnFiles.find((f) => f.path === command.path)!;
      const problem = file.path.endsWith('Tax.cs') ? 'Tax.cs was not undone: changed since.' : null;
      const undone = file.parts[command.part ?? -1];
      if (undone) undone.undone = !problem;
      const left = undone && file.parts.some((one) => !one.undone);
      if (problem) file.note = 'changed since';
      else if (!left) file.note = 'undone';
      emit({ kind: 'undone', id: command.id, prompt: command.prompt, problem });
      break;
    }
    case 'title':
      emit({ kind: 'title', id: command.id, title: 'Fix the order total' });
      break;
    case 'readFiles':
      emit({ kind: 'filesRead', files: command.paths.map((path) => ({ name: path.split('\\').pop()!, path, mediaType: 'image/png', data: 'iVBORw0KGgo=' })) });
      break;
    case 'adviserModels':
      later(400, () => listModels(emit, command.provider, command.model));
      break;
    case 'tryAdviser':
      later(200, () => tryAdviser(emit, command.item));
      break;
    case 'saveOwnAdvisers':
      saveOwn(emit, command.items);
      break;
    case 'advisers':
      later(150, () => emit({ kind: 'advisers', items: advisers }));
      break;
    case 'stopConsult':
      stopConsult();
      break;
    case 'sideQuestion':
      setTimeout(() => (command.question.endsWith('fail') ? cli({ type: 'control_response', response: { subtype: 'error', request_id: `sideQuestion-${command.number}-1`, error: 'Overloaded' } }) : reply(`sideQuestion-${command.number}-1`, { response: `About **${command.question.split('New side question: ').at(-1)}**: 11 of 20 steps.`, synthetic: false })), 700);
      break;
    case 'setModel':
      reply('setModel-1', {});
      break;
    case 'history': {
      if (location.hash.includes('long')) {
        emit({ kind: 'history', id: command.id, records: longHistory() });
        break;
      }
      const file = location.hash.includes('edited') ? 'C:/Work/Shop/a.txt' : location.hash.includes('planned') ? 'C:/Users/you/.claude/plans/a.md' : '';
      const wrote = file ? [{ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'w1', name: 'Write', input: { file_path: file, content: 'x' } }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'w1', content: 'ok' }] } }] : [];
      later(location.hash.includes('slow') ? 2500 : 0, () => emit({ kind: 'history', id: command.id, records: [{ type: 'user', message: { content: 'Fix the order total' } }, ...wrote, { type: 'assistant', uuid: 'h1', timestamp: new Date().toISOString(), message: { content: [{ type: 'text', text: answer }] } }] }));
      break;
    }
    case 'gitItems':
      if (!location.hash.includes('nogit')) later(30, () => emit({ kind: 'gitItems', items: gitItems }));
      break;
    case 'gitAsk':
      if (location.hash.includes('nogit')) emit({ kind: 'error', text: 'C:\\Work\\Shop is not in a Git repository.' });
      else emit({ kind: 'gitAsked', action: command.action, item: gitItems[0]! });
      break;
    case 'findPaths': {
      const known: Record<string, string> = { 'src/OrderTotal.cs': 'src/OrderTotal.cs', 'OrderTotal.cs': 'src/OrderTotal.cs', 'src\\Checkout.cs': 'src\\Checkout.cs' };
      later(20, () => emit({ kind: 'paths', request: command.request, files: Object.fromEntries(command.paths.filter((path) => path in known).map((path) => [path, known[path]!])) }));
      break;
    }
    case 'drop':
      drop('OrderTotal.cs');
      break;
    case 'files':
      emit({ kind: 'files', query: command.query, items: ['src/OrderTotal.cs', 'src/Checkout.cs', 'tests/OrderTotalTests.cs'].filter((f) => f.toLowerCase().includes(command.query.toLowerCase())) });
  }
}

const log: Command[] = [];
const drop = (...names: string[]): void => emit({ kind: 'code', action: 'add', files: names.map((name) => ({ name, path: `C:\\Work\\Shop\\src\\${name}` })) });
const postFiles = (command: Command, files: ArrayLike<File>): void => {
  log.push(command);
  later(0, () => drop(...Array.from(files, (file) => file.name)));
};
if (location.hash.includes('own')) ((panels.mcp_status as CliEvent).mcpServers as CliEvent[]).push({ ...server('visual-studio', 'dynamic', 'connected', 'sdk'), source: 'sdk' });
window.demoHost = Object.assign(
  { postMessage: (command: Command) => (log.push(command), later(0, () => handle(command)), undefined), postMessageWithAdditionalObjects: postFiles, addEventListener: (_: 'message', listener: Listener) => void listeners.push(listener) } satisfies Bridge,
  { cli, emit, log },
);
