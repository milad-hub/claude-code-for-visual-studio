import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { createHost, createServer } from './host.mjs';
import { readOptions } from './options.mjs';
import { initialize, replies, version } from './replies.mjs';
import { aside } from './scenes.mjs';
import { changeServers, findServers } from './servers.mjs';
import { config, openSession } from './session.mjs';
import { runTurn } from './turn.mjs';

const list = process.argv.slice(2);
mkdirSync(config, { recursive: true });
const note = (text) => appendFileSync(join(config, 'stand-in.log'), `${new Date().toISOString()} ${process.pid} ${text}\n`);
const about = (message) => [message.type, message.subtype, message.request?.subtype, message.request?.message?.method, message.event?.type].filter(Boolean).join(' ');
const fail = (error) => {
  note(`FAIL ${error.message}`);
  process.stderr.write(`Stand-in for claude: ${error.message}\n`);
  process.exit(3);
};
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);

if (list.length === 1 && list[0] === '--version') {
  console.log(`${version} (Claude Code)`);
  process.exit(0);
}

if (list.join(' ') === 'auth status --json') {
  console.log(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }));
  process.exit(0);
}

if (list[0] === 'mcp') {
  await changeServers(list);
  process.exit(0);
}

const making = list.includes('--worktree');
const options = readOptions(making ? [...list, '--include-partial-messages', '--replay-user-messages', '--permission-prompt-tool', 'stdio'] : list);
if (making) {
  const { worktree } = options;
  if (spawnSync('git', ['worktree', 'add', '-q', '-b', `worktree-${worktree}`, `.claude/worktrees/${worktree}`], { stdio: ['ignore', 'ignore', 'inherit'] }).status) process.exit(1);
  execFileSync('git', ['worktree', 'lock', '--reason', `claude session ${worktree} (pid ${process.pid})`, `.claude/worktrees/${worktree}`]);
}
const session = openSession(options);
const settings = { allowed: new Set(), hooks: [] };
const queue = [];
let server;
let current;
note(`start ${session.id}${options.resume ? ' again' : ''}`);

const send = (message) => {
  if (message.type !== 'stream_event') note(`> ${about(message)}`);
  process.stdout.write(`${JSON.stringify(message)}\n`);
};
const host = createHost(send);
send({ type: 'system', subtype: 'hook_started', hook_event: 'SessionStart', uuid: randomUUID(), session_id: session.id });

const stop = () => current?.abort(new Error('stopped'));
const progress = ({ uuid }, state) => send({ type: 'command_lifecycle', command_uuid: uuid, state, uuid: randomUUID(), session_id: session.id });
const takeBack = (messages) => {
  for (const message of messages) {
    queue.splice(queue.indexOf(message), 1);
    progress(message, 'cancelled');
  }
  return messages.map((message) => message.uuid);
};

async function next() {
  if (current) return;
  const message = queue.shift();
  if (!message) return;
  current = new AbortController();
  const { signal } = current;
  progress(message, 'started');
  await runTurn({ changeMode, host, message, options, send, server, session, settings, stop, signal });
  progress(message, signal.aborted ? 'cancelled' : 'completed');
  current = undefined;
  await next();
}

function changeMode(mode) {
  options.mode = mode;
  send({ type: 'system', subtype: 'status', status: null, permissionMode: mode, uuid: randomUUID(), session_id: session.id });
}

const requests = {
  apply_flag_settings({ settings: given }) {
    if (Object.keys(given).join() !== 'bashEditDiffEnabled') throw new Error(`the settings ${Object.keys(given)} are not known here`);
    settings.reportsChanges = given.bashEditDiffEnabled;
    return {};
  },
  cancel_async_message({ message_uuid }) {
    const [cancelled] = takeBack(queue.filter((message) => message.uuid === message_uuid));
    return cancelled ? { cancelled: true, message_uuid } : { cancelled: false };
  },
  initialize({ hooks, sdkMcpServers }) {
    settings.hooks = hooks?.PreToolUse ?? [];
    if (sdkMcpServers?.length) {
      server = createServer(host, sdkMcpServers[0]);
      setImmediate(() => server.start().catch(fail));
    }
    return initialize(options);
  },
  interrupt({ cancel_queued }) {
    const cancelled = cancel_queued ? takeBack([...queue]) : [];
    stop();
    return { still_queued: queue.map((message) => message.uuid), cancelled };
  },
  mcp_message({ message, server_name }) {
    if (server_name !== server?.name || message.method !== 'notifications/tools/list_changed') throw new Error(`the message ${message.method} is not known here`);
    server.list().catch(fail);
    return {};
  },
  mcp_reconnect({ serverName }) {
    if (!findServers(options).some(({ name }) => name === serverName)) throw new Error(`the server ${serverName} is not known here`);
    return {};
  },
  mcp_status: () => ({ mcpServers: [...findServers(options), ...(server ? [{ name: server.name, status: 'connected', scope: 'dynamic', source: 'sdk' }] : [])] }),
  remote_control({ enabled }) {
    if (!enabled) return null;
    const message = { uuid: randomUUID(), message: { role: 'user', content: [{ type: 'text', text: 'Remember the word lantern. Answer with the two letters ok only.' }] } };
    setTimeout(() => {
      send({ type: 'system', subtype: 'bridge_state', state: 'connected', uuid: randomUUID(), session_id: session.id });
      received.user(message);
    }, 300);
    return { session_url: 'https://claude.ai/code/session_standin' };
  },
  rename_session({ title }) {
    session.rename(title);
    send({ type: 'system', subtype: 'session_title_changed', title, uuid: randomUUID(), session_id: session.id });
    return {};
  },
  rewind_files: (request) => session.copies.rewind(request),
  set_model({ model }) {
    options.model = model ?? 'default';
    return {};
  },
  set_permission_mode({ mode }) {
    changeMode(mode === 'manual' ? 'default' : mode);
    return { mode: options.mode };
  },
  side_question: ({ question }) => ({ response: aside(question, session.texts()), synthetic: false }),
};

function requested({ request, request_id }) {
  const answer = requests[request.subtype] ?? (replies[request.subtype] && (() => replies[request.subtype](options)));
  if (!answer || !request_id) throw new Error(`the request ${request.subtype} is not known here`);
  send({ type: 'control_response', response: { subtype: 'success', request_id, response: answer(request) } });
}

const received = {
  control_request: requested,
  control_response: host.answered,
  user(message) {
    if (!message.uuid || !Array.isArray(message.message?.content)) throw new Error('a message needs a uuid and a list of parts');
    if (message.priority) throw new Error(`the priority ${message.priority} is not known here`);
    queue.push(message);
    progress(message, 'queued');
    next().catch(fail);
  },
};

const input = createInterface({ input: process.stdin });
input.on('line', (line) => {
  const message = JSON.parse(line);
  note(`< ${about(message)}`);
  if (!received[message.type]) throw new Error(`the message type ${message.type} is not known here`);
  received[message.type](message);
});
input.on('close', () => {
  note('end of input');
});
