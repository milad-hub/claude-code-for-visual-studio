import type { Bridge, CliEvent, Command, HostMessage } from '../src/host.ts';

type Listener = (event: { data: HostMessage }) => void;
const listeners: Listener[] = [];
const emit = (message: HostMessage): void => listeners.forEach((listener) => listener({ data: structuredClone(message) }));
const later = (ms: number, work: () => void): number => window.setTimeout(work, ms);
const levels = ['low', 'medium', 'high', 'xhigh', 'max'];
const model = (value: string, resolvedModel: string, displayName: string, description: string): CliEvent => ({ value, resolvedModel, displayName, description, supportedEffortLevels: levels, supportsFastMode: true });
const initialize = {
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
};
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

let run = 0;
let busy = 0;
let switchOnFlag = false;
let flagged = false;
let timers: number[] = [];
const session = '3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f';
const cli = (event: CliEvent): void => emit({ kind: 'cli', run, event });
const reply = (id: string, response: unknown): void => cli({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
const tool = (id: string, name: string, input: unknown): void => cli({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
const output = (id: string, content: string, result?: unknown): void => cli({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content }] }, tool_use_result: result });

function finish(): void {
  const started = Date.now();
  const words = answer.split(/(?<= )/);
  cli({ type: 'stream_event', event: { type: 'message_start', message: { id: 'm1' } } });
  cli({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'text' } } });
  words.forEach((text, i) => timers.push(later(i * 12, () => cli({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { text } } }))));
  timers.push(
    later(words.length * 12 + 50, () => {
      cli({ type: 'assistant', uuid: `a${started}`, message: { content: [{ type: 'text', text: answer }], usage: { cache_creation: { ephemeral_1h_input_tokens: 10 } } } });
      cli({ type: 'result', subtype: 'success', terminal_reason: 'completed' });
      busy = 0;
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
      cli({ type: 'control_request', request_id: 'p1', request: { subtype: 'can_use_tool', tool_name: 'Edit', input: { file_path: 'src/OrderTotal.cs', old_string: 'var total = price * (1 + taxRate) - discount;\nreturn total * (1 + taxRate);', new_string: 'return (price - discount) * (1 + taxRate);' }, permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] } });
    }),
  );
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

function handle(command: Command): void {
  switch (command.kind) {
    case 'ready':
      emit({ kind: 'state', folder: 'C:\\Work\\Shop', trusted: !location.hash.includes('trust'), installed: !location.hash.includes('missing') });
      break;
    case 'trust':
      emit({ kind: 'state', folder: 'C:\\Work\\Shop', trusted: true, installed: true });
      break;
    case 'start':
      run++;
      timers.forEach(clearTimeout);
      timers = [];
      busy = 0;
      emit({ kind: 'started', run });
      reply('initialize-1', initialize);
      reply('settings-1', { applied: { model: 'claude-opus-5-5', effort: command.effort ?? 'high' }, switchOnFlag: command.switchOnFlag ?? switchOnFlag });
      break;
    case 'setSwitchOnFlag':
      switchOnFlag = command.on;
      reply('setSwitchOnFlag-1', {});
      break;
    case 'send':
      flagged = command.text.startsWith('flag');
      if (flagged) pause();
      else if (command.text.startsWith('ask')) {
        busy = 1;
        const options = (...labels: string[]) => labels.map((label) => ({ label, description: `Use ${label.toLowerCase()}` }));
        cli({ type: 'control_request', request_id: 'q1', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions: [{ header: 'Storage', question: 'Where should orders be saved?', options: options('Database', 'File') }, { header: 'Tests', question: 'Which tests should I add?', multiSelect: true, options: options('Unit', 'Integration') }] } } });
      } else work();
      break;
    case 'answer':
      if (flagged) {
        flagged = false;
        if (command.choice === 'retry_fallback') switched();
        else cli({ type: 'result', subtype: 'success', terminal_reason: 'completed' });
        break;
      }
      if (command.allow) output('t2', 'Updated', { structuredPatch: [{ oldStart: 11, newStart: 11, lines: [' {', '-    var total = price * (1 + taxRate) - discount;', '-    return total * (1 + taxRate);', '+    return (price - discount) * (1 + taxRate);', ' }'] }] });
      finish();
      break;
    case 'interrupt':
      if (!busy) break;
      timers.forEach(clearTimeout);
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
      reply('settings-2', { applied: { model: 'claude-opus-5' }, switchOnFlag });
      break;
    case 'usage':
      reply('usage-1', { session: { total_lines_added: 14_000, total_lines_removed: 463 } });
      break;
    case 'context':
      reply('context-1', { percentage: 14, totalTokens: 143_000, rawMaxTokens: 1_000_000, categories: [['System prompt', 3094], ['System tools', 28_241], ['Memory files', 3420], ['Skills', 9949], ['Messages', 98_296], ['Autocompact buffer', 33_000, 'buffer'], ['Free space', 824_000, 'free']].map(([name, tokens, kind = 'used']) => ({ name, tokens, kind })) });
      break;
    case 'listSessions':
      emit({ kind: 'sessions', items: [{ id: session, title: 'Fix the order total', modified: Date.now() - 120_000 }, { id: '4f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f', title: 'Add a checkout page', modified: Date.now() - 90_000_000 }] });
      break;
    case 'history':
      emit({ kind: 'history', id: command.id, records: [{ type: 'user', message: { content: 'Fix the order total' } }, { type: 'assistant', uuid: 'h1', timestamp: new Date().toISOString(), message: { content: [{ type: 'text', text: answer }] } }] });
      break;
    case 'files':
      emit({ kind: 'files', query: command.query, items: ['src/OrderTotal.cs', 'src/Checkout.cs', 'tests/OrderTotalTests.cs'].filter((f) => f.toLowerCase().includes(command.query.toLowerCase())) });
  }
}

const log: Command[] = [];
window.parleyDemo = Object.assign(
  { postMessage: (command: Command) => (log.push(command), later(0, () => handle(command)), undefined), addEventListener: (_: 'message', listener: Listener) => void listeners.push(listener) } satisfies Bridge,
  { emit, log },
);
