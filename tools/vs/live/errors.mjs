import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { connect, forget, openChat, script, sleep } from '../chat.mjs';

const vsix = process.argv[2];
const root = fileURLToPath(new URL('../../../', import.meta.url));
const project = join(root, 'tmp', 'error-check');
const solution = join(root, 'live-check.slnx');
if (existsSync(solution)) throw new Error(`${solution} is already there.`);
const code = join(project, 'Order.cs');

let failed = 0;
const ok = (name, value, detail = '') => {
  if (!value) failed++;
  console.log(value ? 'ok  ' : 'FAIL', name, value ? '' : detail);
};
const command = async (...args) => {
  for (let i = 0; ; i++)
    try {
      return script('command', '-Command', ...args);
    } catch (error) {
      if (i === 10) throw error;
      await sleep(2000);
    }
};

const strange = mkdtempSync(join(tmpdir(), 'error-check-'));
mkdirSync(project, { recursive: true });
writeFileSync(join(project, 'Check.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n');
writeFileSync(code, 'namespace Check;\n\npublic static class Order\n{\n    public static int Total(int price)\n    {\n        int unused;\n        return price * taxRate;\n    }\n}\n');
writeFileSync(join(strange, 'Strange.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n');
writeFileSync(join(strange, 'Strange.cs'), 'class Strange { int Value = secretName; }\n');
writeFileSync(join(strange, 'Strange.slnx'), '<Solution><Project Path="Strange.csproj" /></Solution>\n');
writeFileSync(solution, '<Solution><Project Path="tmp/error-check/Check.csproj" /></Solution>\n');
const made = [];
let chat;
try {
  console.log(execFileSync('pwsh', ['-NoProfile', '-File', fileURLToPath(new URL('../start.ps1', import.meta.url)), '-Target', solution, ...(vsix ? ['-Vsix', vsix] : [])], { encoding: 'utf8' }).trim());
  await openChat();
  chat = await connect();
  const { run, until, say } = chat;
  const post = (message) => run(`window.chrome.webview.postMessage(${JSON.stringify(message)})`);
  const events = (test) => run(`__live.filter((m)=>${test})`);
  ok('the chat is ready', await until(`!document.getElementById('input').disabled`, 40));
  await run(`window.__live=[];window.chrome.webview.addEventListener('message',(e)=>__live.push(e.data))`);
  await run(`document.getElementById('new').click()`);
  await until(`__live.some((m)=>m.kind==='cli'&&String(m.event.response?.request_id).startsWith('initialize'))`, 30);
  await post({ kind: 'setModel', value: 'haiku' });
  const ask = async (text) => {
    await run(`__live.length=0`);
    await say(text);
    const done = await until(`__live.some((m)=>m.kind==='cli'&&m.event.type==='result')`, 60);
    const id = (await events(`m.kind==='cli'&&m.event.subtype==='init'`)).at(-1)?.event.session_id;
    if (id && !made.includes(id)) made.push(id);
    return {
      done,
      asked: await run(`__live.some((m)=>m.kind==='cli'&&m.event.type==='control_request')`),
      tool: (await events(`m.kind==='cli'&&m.event.type==='assistant'`)).flatMap((m) => m.event.message.content).filter((part) => part.type === 'tool_use').map((part) => part.name),
      list: (await events(`m.kind==='cli'&&m.event.type==='user'`)).flatMap((m) => m.event.message.content).filter((part) => part.type === 'tool_result').map((part) => (typeof part.content === 'string' ? part.content : part.content.map((c) => c.text).join('\n'))).join('\n---\n'),
      text: (await events(`m.kind==='cli'&&m.event.type==='result'`)).at(-1)?.event.result ?? '',
    };
  };
  const good = (turn) => turn.done && !turn.asked && turn.tool.length > 0 && turn.tool.every((name) => name === 'mcp__visual-studio__get_errors') && /tmp\\error-check\\Order\.cs\(8,24\): error CS0103/.test(turn.list) && /Order\.cs/.test(turn.text) && /\b8\b/.test(turn.text);

  await command('File.OpenFile', '-Arguments', code);
  await sleep(8000);
  await post({ kind: 'setMode', value: 'default' });
  let turn = await ask('Which errors do I have in Visual Studio? Name file, line and code. Ask me nothing.');
  ok('an error in an open file is named, without a question', good(turn), JSON.stringify(turn).slice(0, 900));
  await post({ kind: 'setMode', value: 'plan' });
  turn = await ask('Read the errors again and name file, line and code. Do not plan and ask me nothing.');
  ok('also in Plan mode', good(turn), JSON.stringify(turn).slice(0, 900));
  await post({ kind: 'setMode', value: 'default' });
  await command('Build.BuildSolution');
  await sleep(12000);
  turn = await ask('I have built it. Read all errors and warnings again and name file, line and code.');
  ok('after a build the error is there once, and the warning too', good(turn) && turn.list.match(/CS0103/g).length === 1 && /\(7,13\): warning CS0168/.test(turn.list), JSON.stringify(turn).slice(0, 900));
  console.log(script('error-list', '-Rows', 'hide'));
  try {
    turn = await ask('Read all errors again and name file, line and code.');
    ok('rows hidden by the filter are read too, with the Error List closed', good(turn), JSON.stringify(turn).slice(0, 900));
  } finally {
    console.log(script('error-list', '-Rows', 'show'));
  }
  console.log(script('command', '-Solution', join(strange, 'Strange.slnx')));
  await sleep(6000);
  await command('File.OpenFile', '-Arguments', join(strange, 'Strange.cs'));
  await sleep(6000);
  ok('the chat stays in its folder', await run(`/This chat stays in/.test(document.getElementById('notice').innerText)`));
  turn = await ask('Read the errors once more and tell me what you got. Ask me nothing.');
  ok('a solution in a folder that is not trusted is not read', turn.done && turn.tool.length > 0 && /has not trusted/.test(turn.list) && !/secretName|Strange/.test(turn.list), JSON.stringify(turn).slice(0, 900));
  ok('the step has a readable name', await run(`/Read the Error List/.test(document.getElementById('content').innerText)`));
} finally {
  if (chat && made.length) {
    script('command', '-Solution', solution);
    await sleep(3000);
    await forget(chat, made);
    chat.close();
  }
  console.log(script('close'));
  rmSync(solution, { force: true });
  rmSync(strange, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
