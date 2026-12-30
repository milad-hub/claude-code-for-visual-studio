import type { Adviser, AdviserModel, CliEvent, ConsultWish, HostMessage, OwnAdviser } from '../src/host.ts';

export let advisers: Adviser[] = [
  { id: 'claude', name: 'Claude', about: 'A second Claude on your account. Reads this folder, changes nothing.', installed: true, models: [] },
  {
    id: 'codex',
    name: 'Codex',
    about: 'Goes to OpenAI. Can read any file on this computer, changes nothing.',
    installed: true,
  },
  { id: 'opencode', name: 'OpenCode', about: 'Goes to the provider you set in OpenCode. Runs in its read-only mode.', installed: true },
  { id: 'gemini', name: 'Gemini', about: '', installed: false },
  { id: 'copilot', name: 'GitHub Copilot', about: '', installed: false },
  { id: 'qwen', name: 'Qwen Code', about: '', installed: false },
  { id: 'ollama', name: 'Ollama', about: '', installed: false },
];

const models: Record<string, AdviserModel[]> = {
  opencode: Array.from({ length: 40 }, (_, i) => ({ id: `openrouter/model-${i}`, name: `OpenRouter/Model ${i}` })),
  codex: [
    { id: 'gpt-6.3', name: 'GPT-6.3', efforts: ['low', 'medium', 'high', 'xhigh'] },
    { id: 'gpt-6-luna', name: 'GPT-6 Luna', efforts: ['low', 'medium'] },
  ],
};

let asked = false;
let signedIn = false;

export function listModels(emit: Emit, provider: string, model?: string): void {
  signedIn ||= provider === 'opencode' && asked;
  asked ||= provider === 'opencode';
  if (provider === 'opencode' && !signedIn) return emit({ kind: 'adviserModels', provider, problem: 'Sign in to OpenCode in a terminal first.' });
  const list = models[provider] ?? (provider.startsWith('own-') ? [{ id: 'qwen3-coder', name: 'qwen3-coder', efforts: [] }] : undefined);
  emit({ kind: 'adviserModels', provider, models: list?.map((one) => (one.id === model && !one.efforts ? { ...one, efforts: ['low', 'high'] } : one)) });
}

export function tryAdviser(emit: Emit, { id, place }: OwnAdviser): void {
  const works = place.includes('8080');
  emit({ kind: 'adviserTried', provider: id, ...(works ? { models: [{ id: 'qwen3-coder', name: 'qwen3-coder', efforts: [] }] } : { problem: `${place} cannot be reached.` }) });
}

export function saveOwn(emit: Emit, items: OwnAdviser[]): void {
  const problem = items.some(({ name }) => !name) ? 'Give it a name of up to 40 characters.' : undefined;
  if (!problem) {
    advisers = advisers.filter(({ own }) => !own);
    const about = 'Goes to a server on this computer. Gets the question, and your changes for a code review.';
    advisers.push(...items.map(({ id, name, type, place, key }) => ({ id, name, about, installed: true, own: { type, place, key } })));
  }
  emit({ kind: 'advisers', items: advisers, problem });
}

const opinion = `**Not ready.** One point can lose money, one is a detail.

1. \`OrderTotal.cs\` line 14: the discount is taken off after the tax. An order with 10% discount pays tax on the full price. Take it off first.
2. \`OrderTotalTests.cs\`: no test has a discount and a tax together.

See [the rules](https://example.com/tax) for rounding. I did not check the checkout page.`;

const question = 'Goal: tax is added once, after the discount.\nChanged: src/OrderTotal.cs, tests/OrderTotalTests.cs\nThe tests pass. Is the calculation right, and what is missing?';

type Emit = (message: HostMessage) => void;
let number = 0;
let timers: number[] = [];
let stopped = (): void => {};

export function stopConsult(): void {
  timers.forEach(clearTimeout);
  timers = [];
  stopped();
}

export function runConsult(emit: Emit, cli: (event: CliEvent) => void, wish: ConsultWish, text: string, pictures: number, done: () => void): void {
  number += 1;
  const at = (ms: number, work: () => void): unknown => timers.push(window.setTimeout(work, ms));
  const { action, provider, model, effort } = wish;
  if (text.startsWith('missed')) return void at(400, () => {
    done();
    emit({ kind: 'consultMissed', action });
  });
  const run = number;
  const id = `o${run}`;
  const end = (state: 'done' | 'failed' | 'stopped', said: string, problem?: string, detail?: string): void => {
    stopped = () => {};
    emit({ kind: 'consultEnded', number: run, state, text: said, problem, detail });
    const content = state === 'done' ? `The opinion of another AI. It can be wrong.\n\n<opinion>\n${said}\n</opinion>` : `No opinion. ${said}`;
    cli({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content }] } });
    done();
  };
  at(500, () => {
    cli({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'mcp__visual-studio__consult', input: { request: 'a1', action, question } }] } });
    const { name } = advisers.find((adviser) => adviser.id === provider)!;
    emit({ kind: 'consultStarted', number: run, action, provider: { id: provider, name }, model, effort, question, pictures });
    stopped = () => end('stopped', '');
  });
  if (text.startsWith('limit')) return void at(900, () => end('failed', 'The limit of your plan or account at Codex is reached.', 'limit', 'You have hit your usage limit. Try again at 11:40 PM.'));
  if (text.startsWith('fail'))
    return void at(900, () => end('failed', 'This model cannot be used with your account at Codex.', 'model', "The 'gpt-6.3' model is not supported when using Codex with a ChatGPT account."));
  ['Read src/OrderTotal.cs', 'Search "taxRate" in src', 'Read tests/OrderTotalTests.cs'].forEach((step, i) => at(700 + i * 150, () => emit({ kind: 'consultNews', number: run, step })));
  if (text.startsWith('slow')) return;
  const parts = opinion.split(/(?<= )/);
  parts.forEach((part, i) => at(1200 + i * 12, () => emit({ kind: 'consultNews', number: run, text: part })));
  at(1300 + parts.length * 12, () => end('done', opinion));
}
