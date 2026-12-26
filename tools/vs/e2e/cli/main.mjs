import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { createHost, createServer } from './host.mjs';
import { readOptions } from './options.mjs';
import { initialize, replies, version } from './replies.mjs';
import { aside } from './scenes.mjs';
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

const options = readOptions(list);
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

async function next() {
  if (current) return;
  const message = queue.shift();
  if (!message) return;
  current = new AbortController();
  await runTurn({ host, message, options, send, server, session, settings, signal: current.signal });
  current = undefined;
  await next();
}

const requests = {
  initialize({ hooks, sdkMcpServers }) {
    settings.hooks = hooks?.PreToolUse ?? [];
    if (sdkMcpServers?.length) {
      server = createServer(host, sdkMcpServers[0]);
      setImmediate(() => server.start().catch(fail));
    }
    return initialize(options);
  },
  interrupt({ cancel_queued }) {
    const cancelled = cancel_queued ? queue.splice(0).map((message) => message.uuid) : [];
    current?.abort(new Error('stopped'));
    return { still_queued: queue.map((message) => message.uuid), cancelled };
  },
  mcp_message({ message, server_name }) {
    if (server_name !== server?.name || message.method !== 'notifications/tools/list_changed') throw new Error(`the message ${message.method} is not known here`);
    server.list().catch(fail);
    return {};
  },
  set_model({ model }) {
    options.model = model ?? 'default';
    return {};
  },
  set_permission_mode({ mode }) {
    options.mode = mode === 'manual' ? 'default' : mode;
    return { mode: options.mode };
  },
  side_question: ({ question }) => ({ response: aside(question), synthetic: false }),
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
    queue.push(message);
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
