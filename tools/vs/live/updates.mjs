import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, openChat, sleep } from '../chat.mjs';

const folder = process.argv[2];
if (!folder) throw new Error('Give the folder that is open in the test Visual Studio.');
const settings = join(folder, '.mcp.json');
if (existsSync(settings)) throw new Error('This check writes .mcp.json, and the folder already has one.');

let failed = 0;
const ok = (name, value, detail = '') => {
  if (!value) failed++;
  console.log(value ? 'ok  ' : 'FAIL', name, value ? '' : detail);
};

await openChat();
const chat = await connect();
const { run, until, say } = chat;
const post = (command) => run(`window.chrome.webview.postMessage(${JSON.stringify(command)})`);
const click = (selector) => run(`document.querySelector(${JSON.stringify(selector)}).click()`);
const events = (test) => run(`__live.filter((m)=>${test})`);
const idle = (seconds) => until(`document.getElementById('working').hidden&&!document.querySelector('.card')&&__live.some((m)=>m.kind==='cli'&&m.event.type==='result')`, seconds);
const fresh = async () => {
  await run(`__live.length=0`);
  await click('#new');
  await until(`__live.some((m)=>m.kind==='cli'&&String(m.event.response?.request_id).startsWith('initialize'))`, 30);
  await post({ kind: 'setModel', value: 'haiku' });
};
const sessionId = async () => (await events(`m.kind==='cli'&&m.event.subtype==='init'`)).at(-1)?.event.session_id;
const made = [];

try {
  ok('the chat is ready', await until(`!document.getElementById('input').disabled`, 40));
  await run(`(()=>{if(window.__live)return;window.__live=[];window.chrome.webview.addEventListener('message',(e)=>__live.push(e.data))})()`);
  const saved = await run(`localStorage.getItem('preferences')`);

  await fresh();
  await post({ kind: 'setMode', value: 'plan' });
  await sleep(500);
  await say('Answer with the single word pear. Do not plan anything.');
  ok('a reply in Plan mode', await idle(60));
  const planned = await sessionId();
  made.push(planned);
  await fresh();
  ok('a new chat does not start in Plan mode', !/plan/i.test(await run(`document.getElementById('mode').innerText`)));
  await run(`__live.length=0`);
  await post({ kind: 'listSessions' });
  await until(`__live.some((m)=>m.kind==='sessions')`, 10);
  const title = (await events(`m.kind==='sessions'`)).at(-1).items.find((item) => item.id === planned)?.title;
  await run(`__live.length=0`);
  await run(`[...document.querySelectorAll('.recent')].find((row)=>row.innerText.includes(${JSON.stringify(title)})).click()`);
  await until(`__live.some((m)=>m.kind==='cli'&&String(m.event.response?.request_id).startsWith('initialize'))`, 30);
  await sleep(300);
  const mode = await run(`document.getElementById('mode').innerText`);
  ok('the session opens again in Plan mode', /plan/i.test(mode), mode);

  writeFileSync(settings, JSON.stringify({ mcpServers: { 'live-check': { url: 'https://example.invalid/mcp' } } }));
  await say('/mcp');
  ok('the MCP card names the mistake', await until(`/live-check \\(Project\\): It has an address but no "type"/.test(document.getElementById('dialog-place').innerText)`, 15), 'not shown');
  rmSync(settings);
  await run(`document.querySelector('#dialog-place [aria-label="Close"]')?.click()`);

  await fresh();
  await post({ kind: 'setMode', value: 'default' });
  await say('Start one general-purpose subagent in the foreground with this task: "Think of three animals and list them in your answer. Then write them to live-check-animals.txt with the Write tool. If that is refused, still report the three animals." Then tell me in one line what it reported.');
  ok('the subagent asks', await until(`!!document.querySelector('.card')`, 90));
  await sleep(700);
  const asked = (await events(`m.kind==='cli'&&m.event.type==='control_request'`)).at(-1)?.event.request;
  ok('the question comes from a subagent', !!asked?.agent_id && asked.tool_name === 'Write', asked?.tool_name);
  await run(`[...document.querySelectorAll('.card button')].find((button)=>/^\\s*\\d?\\s*No\\b/.test(button.innerText)).click()`);
  ok('the reply goes on to its end', await idle(90));
  made.push(await sessionId());
  const results = JSON.stringify((await events(`m.kind==='cli'&&m.event.type==='user'&&!m.event.parent_tool_use_id`)).map((m) => m.event.message.content));
  ok('the subagent still reported', !/interrupted by user/.test(results) && /hand-back|report/i.test(results), results.slice(0, 300));
  ok('nothing was written', !existsSync(join(folder, 'live-check-animals.txt')));
  ok('saved choices are untouched', (await run(`localStorage.getItem('preferences')`)) === saved);
  ok('no error on the page', !(await events(`m.kind==='error'`)).length);
} finally {
  if (existsSync(settings)) rmSync(settings);
  await fresh();
  await run(`__live.length=0`);
  await post({ kind: 'listSessions' });
  await until(`__live.some((m)=>m.kind==='sessions')`, 10);
  const items = (await events(`m.kind==='sessions'`)).at(-1).items.filter((item) => made.includes(item.id)).map(({ id, version }) => ({ id, version }));
  await post({ kind: 'sessionAction', action: 'delete', archived: false, items });
  await until(`__live.some((m)=>m.kind==='sessionDone')`, 10);
  const done = (await events(`m.kind==='sessionDone'`)).at(-1);
  console.log(`${done?.done.length ?? 0} of ${made.length} test sessions deleted`);
  chat.close();
}
process.exit(failed ? 1 : 0);
