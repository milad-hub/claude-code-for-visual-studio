import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const limit = 60_000;
const atOnce = 4;
const panels = ['mcp_status', 'get_hooks_listing', 'get_memory_dialog', 'get_sandbox_dialog', 'get_skills_dialog', 'get_status', 'list_permission_rules', 'get_chrome_dialog', 'get_settings', 'get_context_usage', 'get_usage'];

const wanted = process.argv.slice(2).filter((name) => name !== '--stand-in');
const standIn = process.argv.includes('--stand-in') && fileURLToPath(new URL('../vs/e2e/cli/main.mjs', import.meta.url));
const needsClaude = ['shared selection', 'attachments', 'Remote Control', 'a background agent'];
const claude = standIn ? process.execPath : [join(homedir(), '.local', 'bin'), ...(process.env.PATH ?? '').split(delimiter)].map((folder) => join(folder, 'claude.exe')).find(existsSync);
if (!claude) throw new Error('claude.exe was not found.');
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('CLAUDE') || name === 'CLAUDE_CONFIG_DIR'));
const root = mkdtempSync(join(tmpdir(), 'claude-compatibility-'));
env.CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING = 'true';
if (standIn) env.CLAUDE_CONFIG_DIR = join(root, 'config');
const running = new Set();

const expect = (value, what) => {
  if (!value) throw new Error(what);
  return value;
};

function open(folder, { at, fork = false, keep = false, resume, settings, tree, ask = () => ({ behavior: 'deny', message: 'Not in this check.' }), tool, hook } = {}) {
  const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--replay-user-messages', '--permission-prompt-tool', 'stdio', '--model', 'haiku', '--permission-mode', 'default', '--strict-mcp-config', '--setting-sources', 'project'];
  if (!keep) args.push('--no-session-persistence');
  if (resume) args.push('--resume', resume);
  if (tree) args.push('--worktree', tree);
  if (settings) args.push('--settings', JSON.stringify(settings));
  if (fork) args.push('--fork-session');
  if (at) args.push('--resume-session-at', at);
  const child = spawn(claude, standIn ? [standIn, ...args] : args, { cwd: folder, env, windowsHide: true });
  running.add(child);
  const events = [];
  const asked = [];
  const waiting = new Set();
  let ended = false;
  let errors = '';
  const look = () => waiting.forEach((check) => check());
  child.stderr.on('data', (data) => (errors += data));
  child.stdin.on('error', () => {});
  child.on('close', () => {
    ended = true;
    running.delete(child);
    look();
  });
  const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
  createInterface({ input: child.stdout }).on('line', (line) => {
    const event = JSON.parse(line);
    events.push(event);
    if (event.type === 'control_request') {
      asked.push(event.request);
      const response = event.request.subtype === 'can_use_tool' ? ask(event.request) : tool && event.request.subtype === 'mcp_message' ? tool(event.request) : hook && event.request.subtype === 'hook_callback' ? hook(event.request) : null;
      if (response === undefined) return look();
      send({ type: 'control_response', response: response ? { subtype: 'success', request_id: event.request_id, response } : { subtype: 'error', request_id: event.request_id, error: 'Not supported.' } });
    }
    look();
  });
  const next = (matches, what, from = 0) =>
    new Promise((resolve, reject) => {
      const done = (finish, value) => {
        clearTimeout(timer);
        waiting.delete(check);
        finish(value);
      };
      const check = () => {
        const found = events.slice(from).find(matches);
        if (found) done(resolve, found);
        else if (ended) done(reject, new Error(`claude ended before: ${what}. ${errors.trim().slice(0, 200)}`));
      };
      const timer = setTimeout(() => done(reject, new Error(`no answer in time: ${what}`)), limit);
      waiting.add(check);
      check();
    });
  const request = async (subtype, fields = {}) => {
    const id = randomUUID();
    send({ type: 'control_request', request_id: id, request: { subtype, ...fields } });
    const { response } = await next((event) => event.type === 'control_response' && event.response.request_id === id, subtype);
    expect(response.subtype === 'success', `${subtype} was refused`);
    return response.response ?? {};
  };
  const say = async (content) => {
    const from = events.length;
    const uuid = randomUUID();
    send({ type: 'user', uuid, message: { role: 'user', content: [content].flat().map((part) => (typeof part === 'string' ? { type: 'text', text: part } : part)) } });
    const result = await next((event) => event.type === 'result', 'the end of the reply', from);
    const turn = events.slice(from);
    return {
      result,
      turn,
      uuid,
      text: turn.filter((event) => event.type === 'assistant').flatMap((event) => event.message.content).filter((part) => part.type === 'text').map((part) => part.text).join('\n'),
    };
  };
  const start = () => request('initialize', { supportedDialogKinds: ['refusal_fallback_prompt'], ...(tool ? { sdkMcpServers: ['visual-studio'] } : {}), ...(hook ? { hooks: { PreToolUse: [{ matcher: 'Read|Edit|MultiEdit|Write|NotebookEdit|Bash|PowerShell', hookCallbackIds: ['save'] }] } } : {}) });
  const close = () =>
    new Promise((resolve) => {
      if (ended) return resolve();
      const timer = setTimeout(() => child.kill(), 10_000);
      child.on('close', () => (clearTimeout(timer), resolve()));
      child.stdin.end();
    });
  return { asked, close, events, next, request, say, send, start };
}

function toolServer(call) {
  const tools = [{ name: 'get_errors', description: 'Errors in the Visual Studio Error List', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true }, _meta: { 'anthropic/alwaysLoad': true } }];
  return ({ server_name, message }) => {
    expect(server_name === 'visual-studio', 'a tool message for another server');
    const answers = { initialize: () => ({ protocolVersion: message.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: server_name, version: '1' } }), 'tools/list': () => ({ tools }), 'tools/call': () => call(message) };
    const result = (answers[message.method] ?? (() => ({})))();
    return result && { mcp_response: { jsonrpc: '2.0', id: message.id ?? 0, result } };
  };
}

async function write(folder, ask) {
  const chat = open(folder, { ask });
  await chat.start();
  const turn = await chat.say('Use the Write tool once to create note.txt with exactly this text: apple. If it is refused, do not try again. Then say done.');
  await chat.close();
  const asked = expect(chat.asked.find((request) => request.tool_name === 'Write'), 'no permission question for Write');
  expect(asked.input?.file_path && asked.input.content !== undefined, 'the question has no file_path or content');
  const file = join(folder, 'note.txt');
  return { ...turn, asked, file: existsSync(file) ? readFileSync(file, 'utf8').trim() : null };
}

function picture() {
  const size = 32;
  const table = Array.from({ length: 256 }, (_, n) => Array.from({ length: 8 }).reduce((c) => (c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1), n) >>> 0);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE((body.reduce((c, byte) => table[(c ^ byte) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.from([0, 0, 0, size, 0, 0, 0, size, 8, 2, 0, 0, 0]);
  const row = Buffer.concat([Buffer.from([0]), ...Array.from({ length: size }, () => Buffer.from([255, 0, 0]))]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: size }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}

function pdf(word) {
  const page = `BT /F1 48 Tf 40 100 Td (${word}) Tj ET`;
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${page.length}>>stream\n${page}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let text = '%PDF-1.4\n';
  const places = objects.map((object, i) => {
    const place = text.length;
    text += `${i + 1} 0 obj${object}endobj\n`;
    return place;
  });
  const table = text.length;
  text += `xref\n0 6\n0000000000 65535 f \n${places.map((place) => `${String(place).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`;
  return Buffer.from(text, 'latin1');
}

function forget(session) {
  const projects = join(env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects');
  for (const project of readdirSync(projects)) {
    const file = join(projects, project, `${session}.jsonl`);
    if (!existsSync(file)) continue;
    rmSync(file);
    for (const folder of [join(projects, project, 'memory'), join(projects, project)])
      if (existsSync(folder) && !readdirSync(folder).length) rmdirSync(folder);
  }
}

const cases = {
  'start, models and an answer': async (folder) => {
    const chat = open(folder);
    const first = await chat.start();
    expect(first.models?.length && first.models.every((model) => model.value && model.displayName && model.resolvedModel), 'the model list has no value, displayName or resolvedModel');
    expect(first.models.some((model) => model.supportedEffortLevels?.length), 'no model lists its effort levels');
    expect(first.commands?.length && first.commands.every((command) => command.name), 'the command list is empty');
    const { result, turn, text, uuid } = await chat.say('Answer with the single word pear.');
    expect(result.subtype === 'success' && /pear/i.test(text), 'no answer');
    expect(turn.some((event) => event.type === 'system' && event.subtype === 'init' && event.session_id && event.permissionMode), 'no init event with session_id and permissionMode');
    expect(turn.some((event) => event.type === 'stream_event' && event.event.delta?.text), 'the text did not stream');
    expect(turn.some((event) => event.type === 'user' && event.uuid === uuid), 'the message did not come back with its id');
    await chat.close();
  },
  'requests behind the menus': async (folder) => {
    const chat = open(folder);
    await chat.start();
    const refused = (await Promise.all(panels.map((name) => chat.request(name, name === 'get_usage' ? { skip_behaviors: true } : {}).then(() => null, (error) => error.message)))).filter(Boolean);
    await chat.request('set_permission_mode', { mode: 'plan' });
    await chat.request('set_model', { model: 'haiku' });
    await chat.close();
    expect(!refused.length, refused.join(', '));
  },
  'permission allowed': async (folder) => {
    const { asked, file } = await write(folder, (request) => ({ behavior: 'allow', updatedInput: request.input }));
    expect(file === 'apple', 'the file was not written');
    expect(asked.permission_suggestions?.length, 'no suggestion for "allow all edits"');
  },
  'permission refused': async (folder) => {
    const { file, turn } = await write(folder, () => ({ behavior: 'deny', message: 'The user said no.', interrupt: false }));
    expect(file === null, 'the file was written');
    expect(turn.some((event) => event.type === 'user' && JSON.stringify(event.message.content).includes('The user said no.')), 'Claude did not get the reason');
  },
  'permission changed': async (folder) => {
    const { file } = await write(folder, (request) => ({ behavior: 'allow', updatedInput: { ...request.input, content: 'cherry' } }));
    expect(file === 'cherry', 'the changed text was not written');
  },
  'stop, then go on': async (folder) => {
    const chat = open(folder);
    await chat.start();
    const long = chat.say('Write the numbers from 1 to 600, one per line, nothing else.');
    long.catch(() => {});
    await chat.next((event) => event.type === 'stream_event' && event.event.delta?.text, 'the first text');
    const since = Date.now();
    await chat.request('interrupt', { cancel_queued: true });
    const { text } = await long;
    expect(Date.now() - since < 10_000 && !/^600$/m.test(text), 'the reply did not stop');
    expect(/plum/i.test((await chat.say('Answer with the single word plum.')).text), 'no answer after the stop');
    await chat.close();
  },
  'continue a session': async (folder) => {
    let session;
    try {
      const first = open(folder, { keep: true });
      await first.start();
      session = (await first.say('Remember the word walrus. Answer with the two letters ok only.')).result.session_id;
      await first.close();
      const again = open(folder, { keep: true, resume: session });
      await again.start();
      const { text, result } = await again.say('Which word should you remember? Answer with that word only.');
      await again.close();
      expect(/walrus/i.test(text), 'the earlier message was forgotten');
      expect(result.session_id === session, 'the session got another id');
    } finally {
      if (session) forget(session);
    }
  },
  'a refusal that stops': async (folder) => {
    const chat = open(folder, { ask: () => ({ behavior: 'deny', message: 'The user said no.', interrupt: true }) });
    await chat.start();
    const { result, turn } = await chat.say('Use the Write tool once to create note.txt with exactly this text: apple. If it is refused, do not try again. Then say done.');
    await chat.close();
    expect(result.subtype === 'error_during_execution', 'the reply went on');
    expect(turn.some((event) => event.type === 'user' && JSON.stringify(event.message.content).includes('[Request interrupted by user for tool use]')), 'the stop is not in the conversation');
  },
  'waiting messages': async (folder) => {
    const chat = open(folder);
    await chat.start();
    const send = (text) => {
      const uuid = randomUUID();
      chat.send({ type: 'user', uuid, message: { role: 'user', content: [{ type: 'text', text }] } });
      return uuid;
    };
    send('Write the numbers from 1 to 80, one per line, nothing else.');
    await chat.next((event) => event.type === 'stream_event' && event.event.delta?.text, 'the first text');
    const kept = send('Answer with the single word pear.');
    const gone = send('Answer with the single word plum.');
    expect((await chat.request('cancel_async_message', { message_uuid: gone })).cancelled === true, 'a waiting message was not taken back');
    expect((await chat.request('cancel_async_message', { message_uuid: randomUUID() })).cancelled === false, 'an unknown message was taken back');
    await chat.next((event) => event.type === 'result' && /pear/i.test(event.result), 'the answer to the waiting message');
    await chat.close();
    const read = chat.events.filter((event) => event.type === 'user' && event.isReplay).map((event) => event.uuid);
    expect(read.at(-1) === kept && !read.includes(gone), 'the messages were read in another order');
    expect(chat.events.filter((event) => event.type === 'result').length === 2, 'the waiting message got no reply of its own');
  },
  'back to an earlier message': async (folder) => {
    let session;
    try {
      const first = open(folder, { ask: (request) => ({ behavior: 'allow', updatedInput: request.input }), keep: true });
      await first.start();
      const { result, turn } = await first.say('Remember the word walrus. Answer with the two letters ok only.');
      session = result.session_id;
      const at = turn.findLast((event) => event.type === 'assistant').uuid;
      const { uuid } = await first.say('Use the Write tool once to create note.txt with exactly this text: apple. If it is refused, do not try again. Then say done.');
      await first.say('Remember the word giraffe. Answer with the two letters ok only.');
      const file = join(folder, 'note.txt');
      expect(existsSync(file), 'the file was not written');
      const preview = await first.request('rewind_files', { user_message_id: uuid, dry_run: true });
      expect(preview.canRewind && preview.filesChanged.length === 1 && preview.deletions === 1 && existsSync(file), 'the preview is wrong');
      expect((await first.request('rewind_files', { user_message_id: uuid, dry_run: false })).canRewind && !existsSync(file), 'the file is still there');
      await first.close();
      const projects = join(env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects');
      const saved = readdirSync(projects).map((project) => join(projects, project, `${session}.jsonl`)).find(existsSync);
      expect(/"type":"(?:last-prompt|ai-title)"/.test(readFileSync(saved, 'utf8').split('"type":"assistant"')[0]), 'the saved session has no title before the first answer');
      const again = open(folder, { at, keep: true, resume: session });
      await again.start();
      const { text } = await again.say('Which word should you remember? Answer with that word only.');
      await again.close();
      expect(/walrus/i.test(text), 'the later message was not forgotten');
    } finally {
      if (session) forget(session);
    }
  },
  'a plan and a question': async (folder) => {
    const allow = (request) => ({ behavior: 'allow', updatedInput: request.input });
    const plans = [];
    const chat = open(folder, {
      ask: (request) => {
        const { input, tool_name } = request;
        if (input.file_path?.endsWith('.md')) plans.push(input.file_path);
        if (tool_name === 'AskUserQuestion') return { behavior: 'allow', updatedInput: { ...input, answers: { [input.questions[0].question]: 'Water' } } };
        if (tool_name !== 'ExitPlanMode') return allow(request);
        const updatedInput = { ...input, plan: `${input.plan}\n\nThe word is walrus.` };
        return { behavior: 'allow', updatedInput, updatedPermissions: [{ type: 'setMode', mode: 'default', destination: 'session' }] };
      },
    });
    await chat.start();
    await chat.request('set_permission_mode', { mode: 'plan' });
    await chat.say('Make a plan with the single line "Write one word" and present it with the ExitPlanMode tool. After it is accepted say done and use no more tools.');
    const { text } = await chat.say('Use the AskUserQuestion tool once with the question "Tea or coffee?", the header "Drink" and the options Tea and Coffee. Then repeat the answer.');
    await chat.close();
    plans.forEach((file) => rmSync(file, { force: true }));
    const plan = expect(chat.asked.find((request) => request.tool_name === 'ExitPlanMode'), 'the plan was not presented');
    expect(plan.input.plan && plan.requires_user_interaction, 'the plan has no text');
    expect(/edited by user[^]*walrus/i.test(JSON.stringify(chat.events)), 'Claude was not told that the plan was changed');
    const modes = chat.events.filter((event) => event.type === 'system' && event.permissionMode).map((event) => event.permissionMode);
    expect(modes[0] === 'plan' && modes.at(-1) === 'default', 'the mode did not change with the plan');
    const [question] = expect(chat.asked.find((request) => request.tool_name === 'AskUserQuestion'), 'there was no question').input.questions;
    expect(question.header && question.options.every((option) => option.label) && question.multiSelect === false, 'the question has no header, labels or multiSelect');
    expect(/water/i.test(text), 'the answer did not reach Claude');
  },
  'a refused subagent': async (folder) => {
    const chat = open(folder, { ask: () => ({ behavior: 'deny', message: 'The user said no.', interrupt: false }) });
    await chat.start();
    const { result, turn } = await chat.say('Use the Agent tool once, with run_in_background false, the type general-purpose and this prompt: "Use the Write tool once to create note.txt with the word apple. If it is refused, stop and say refused." Then say done.');
    await chat.close();
    const asked = expect(chat.asked.find((request) => request.tool_name === 'Write'), 'the subagent did not ask');
    const started = expect(turn.find((event) => event.subtype === 'task_started'), 'the start of the subagent is not reported');
    expect(asked.agent_id === started.task_id && turn.some((event) => event.type === 'assistant' && event.parent_tool_use_id === started.tool_use_id), 'its steps do not say where they belong');
    expect(turn.some((event) => event.subtype === 'task_notification' && event.task_id === started.task_id && event.status === 'completed'), 'its end is not reported');
    expect(result.subtype === 'success' && !existsSync(join(folder, 'note.txt')), 'the reply did not go on');
  },
  'a background agent': async (folder) => {
    const chat = open(folder);
    await chat.start();
    const { turn } = await chat.say('Use the Agent tool once, with run_in_background true, the type general-purpose and this prompt: "Without tools, answer with the word walrus." Then say started.');
    const end = await chat.next((event) => event.subtype === 'task_notification', 'the end of the agent');
    await chat.close();
    const launched = expect(turn.find((event) => event.tool_use_result?.isAsync), 'the start in the background is not reported');
    expect(launched.message.content.some((part) => part.tool_use_id === end.tool_use_id), 'the end names another step');
    expect(end.status === 'completed' && end.summary_is_report && /walrus/i.test(end.summary), 'the report does not come with the end');
  },
  'a renamed copy': async (folder) => {
    const made = [];
    try {
      const first = open(folder, { keep: true });
      await first.start();
      made.push((await first.say('Remember the word walrus. Answer with the two letters ok only.')).result.session_id);
      expect((await first.request('rename_session', { title: 'About a walrus', source: 'host' })) && first.events.some((event) => event.subtype === 'session_title_changed' && event.title === 'About a walrus'), 'the new name is not reported');
      await first.close();
      const copy = open(folder, { fork: true, keep: true, resume: made[0] });
      await copy.start();
      const { result, text } = await copy.say('Which word should you remember? Answer with that word only.');
      made.push(result.session_id);
      await copy.close();
      expect(/walrus/i.test(text), 'the copy does not know the conversation');
      expect(made[0] !== made[1], 'the copy has the same id');
    } finally {
      new Set(made).forEach(forget);
    }
  },
  'tools inside Visual Studio': async (folder) => {
    const chat = open(folder, { ask: (request) => ({ behavior: 'allow', updatedInput: request.input }), tool: toolServer(() => ({ content: [{ type: 'text', text: 'Order.cs(12,5): error CS0103: The name taxRat does not exist' }] })) });
    await chat.start();
    const { text } = await chat.say('Call get_errors once. Answer with the error code only.');
    await chat.close();
    const asked = expect(chat.asked.find((request) => request.subtype === 'can_use_tool'), 'no permission question for the tool');
    expect(asked.tool_name === 'mcp__visual-studio__get_errors' && asked.mcp_server?.name === 'visual-studio' && asked.mcp_server.source === 'sdk', 'the question does not say where the tool comes from');
    expect(/CS0103/.test(text), 'the result did not reach Claude');
  },
  'changed tool list': async (folder) => {
    let tools = [];
    const chat = open(folder, { tool: ({ server_name, message }) => ({ mcp_response: { jsonrpc: '2.0', id: message.id ?? 0, result: message.method === 'initialize' ? { protocolVersion: message.params.protocolVersion, capabilities: { tools: { listChanged: true } }, serverInfo: { name: server_name, version: '1' } } : message.method === 'tools/list' ? { tools } : {} } }) });
    await chat.start();
    await chat.say('Answer with ok.');
    tools = [{ name: 'get_debug_state', description: 'Where the debugger stopped', inputSchema: { type: 'object', properties: {} } }];
    const from = chat.events.length;
    await chat.request('mcp_message', { server_name: 'visual-studio', message: { jsonrpc: '2.0', method: 'notifications/tools/list_changed' } });
    await chat.next((event) => event.request?.message?.method === 'tools/list', 'the question for the new list', from);
    const { turn } = await chat.say('Answer with ok.');
    await chat.close();
    expect(turn.find((event) => event.subtype === 'init')?.tools.includes('mcp__visual-studio__get_debug_state'), 'the new tool is not there');
  },
  'chat in a worktree': async (folder) => {
    const git = (...args) => spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: folder, encoding: 'utf8' }).stdout;
    git('init', '-q', '-b', 'main');
    git('commit', '-q', '--no-verify', '--allow-empty', '-m', 'first');
    const chat = open(folder, { tree: 'tax-fix' });
    await chat.start();
    await chat.close();
    expect(existsSync(join(folder, '.claude', 'worktrees', 'tax-fix', '.git')), 'the copy is not in .claude/worktrees');
    expect(git('branch').includes('worktree-tax-fix'), 'the branch has another name');
    const lock = join(folder, '.git', 'worktrees', 'tax-fix', 'locked');
    expect(!existsSync(lock) || /^claude session .*\(pid \d+\)/.test(readFileSync(lock, 'utf8')), 'the lock has another text');
  },
  'side question': async (folder) => {
    const chat = open(folder);
    await chat.start();
    const { response } = await chat.request('side_question', { question: 'What is 2 + 3? Answer with the number.' });
    await chat.close();
    expect(/5/.test(response), 'no answer');
  },
  'stop during a tool': async (folder) => {
    let called;
    const chat = open(folder, { ask: (request) => ({ behavior: 'allow', updatedInput: request.input }), tool: toolServer((message) => void (called = message.id)) });
    await chat.start();
    const turn = chat.say('Call get_errors once. Answer with the error code only.');
    turn.catch(() => {});
    await chat.next((event) => event.request?.message?.method === 'tools/call', 'the tool call');
    await chat.request('interrupt', { cancel_queued: true });
    const notice = await chat.next((event) => event.request?.message?.method === 'notifications/cancelled', 'the notice that the call is cancelled');
    expect(notice.request.message.params.requestId === called, 'the notice names another call');
    await turn;
    await chat.close();
  },
  'save before reading': async (folder) => {
    const file = join(folder, 'word.txt');
    writeFileSync(file, 'old\n');
    const seen = [];
    const refusal = { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'word.txt is read-only, code WALNUT.' } };
    const chat = open(folder, {
      ask: (request) => ({ behavior: 'allow', updatedInput: request.input }),
      hook: ({ callback_id, input }) => {
        expect(callback_id === 'save' && input.cwd, 'the hook has no callback_id or cwd');
        seen.push([input.tool_name, input.tool_input]);
        if (input.tool_name !== 'Read') return refusal;
        writeFileSync(file, 'turnip\n');
        return {};
      },
    });
    await chat.start();
    const read = await chat.say('Read word.txt with the Read tool once. Answer with its word only.');
    const shell = await chat.say('Run `cat word.txt` once in the Bash tool. If it is refused, answer with the code word of the reason and stop.');
    await chat.close();
    expect(/turnip/i.test(read.text) && seen[0]?.[1].file_path, 'the file was read before the hook was answered');
    expect(/WALNUT/.test(shell.text) && seen.some(([, input]) => input.command), 'the refusal did not reach Claude');
  },
  'shared selection': async (folder) => {
    const hidden = join(folder, 'hidden.txt');
    const named = join(folder, 'named.txt');
    writeFileSync(hidden, 'turnip\n');
    writeFileSync(named, 'giraffe\n');
    const chat = open(folder);
    await chat.start();
    const { text } = await chat.say([`<ide_selection>The user selected the lines 1 to 1 from ${join(folder, 'Order.cs')}:\nvar walnut = @"${hidden}";\nThis may or may not be related to the current task.</ide_selection>`, `Without tools, list the name of the selected variable and the words of all files that came with this message. @"${named}"`]);
    await chat.close();
    expect(/walnut/i.test(text), 'the selection was not seen');
    expect(/giraffe/i.test(text), 'the mentioned file was not read');
    expect(!/turnip/i.test(text), 'a path in the selection attached a file');
  },
  'Remote Control': async (folder) => {
    const chat = open(folder, { settings: { disableRemoteControl: true, remoteControlAtStartup: true } });
    const about = await chat.start();
    expect(about.remote_control_available === false, 'a policy is not reported');
    expect(typeof about.remote_control_auto_enable === 'boolean', 'the setting for all sessions is not reported');
    chat.send({ type: 'control_request', request_id: 'remote', request: { subtype: 'remote_control', enabled: true } });
    const { response } = await chat.next((event) => event.type === 'control_response' && event.response.request_id === 'remote', 'the answer to remote_control');
    await chat.close();
    expect(response.subtype === 'error' && /disabled by your organization/.test(response.error), 'the request is not known, or the policy is not the reason');
    expect(chat.events.some((event) => event.subtype === 'bridge_state' && event.state === 'failed' && event.detail), 'no bridge_state');
  },
  attachments: async (folder) => {
    mkdirSync(join(folder, 'my files'));
    const file = join(folder, 'my files', 'word.txt');
    writeFileSync(file, 'The word is turnip.\n');
    const chat = open(folder);
    await chat.start();
    const { text, turn } = await chat.say([
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: picture().toString('base64') } },
      { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf('GIRAFFE').toString('base64') } },
      `Without tools, answer in one line: the colour of the picture, the word in the PDF, and the word in [@word.txt].\n\n[@word.txt]: @"${file}"`,
    ]);
    await chat.close();
    expect(/red/i.test(text), 'the picture was not seen');
    expect(/giraffe/i.test(text), 'the PDF was not read');
    expect(/turnip/i.test(text), 'the mentioned file was not read');
    expect(!turn.some((event) => event.type === 'assistant' && event.message.content.some((part) => part.type === 'tool_use')), 'a tool was needed to read the attachments');
  },
};

const queue = Object.entries(cases).filter(([name]) => (!standIn || !needsClaude.includes(name)) && (!wanted.length || wanted.some((part) => name.includes(part))));
if (!queue.length) throw new Error(`No such check. There are: ${Object.keys(cases).join('; ')}`);
const total = queue.length;
const version = spawnSync(claude, [...(standIn ? [standIn] : []), '--version'], { env, encoding: 'utf8' }).stdout.trim();
const began = Date.now();
let failed = 0;
await Promise.all(
  Array.from({ length: atOnce }, async (_, worker) => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, run] = next;
      const folder = join(root, `${worker}-${queue.length}`);
      mkdirSync(folder);
      const since = Date.now();
      const problem = await run(folder).then(() => null, (error) => error.message);
      if (problem) failed++;
      console.log(`${problem ? 'FAIL' : 'ok  '} ${name} (${((Date.now() - since) / 1000).toFixed(0)} s)${problem ? `: ${problem}` : ''}`);
    }
  }),
);
for (const child of running) child.kill();
rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
console.log(`${version}: ${total - failed} of ${total} checks passed in ${((Date.now() - began) / 1000).toFixed(0)} s`);
process.exit(failed ? 1 : 0);
