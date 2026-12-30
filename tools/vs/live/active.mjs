import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { connect, forget, openChat, script, sleep, talk } from '../chat.mjs';

const vsix = process.argv[2];
const root = fileURLToPath(new URL('../../../', import.meta.url));
const place = join(root, 'tmp', 'active check');
const outside = mkdtempSync(join(tmpdir(), 'active-check-'));
const solution = join(root, 'live-check.slnx');
if (existsSync(solution)) throw new Error(`${solution} is already there.`);
const mark = randomBytes(4).toString('hex');
const order = join(place, `Order${mark}.cs`);
const tax = join(place, `Tax${mark}.cs`);
const hidden = join(place, 'hidden.txt');
const away = join(outside, 'Away.cs');

let failed = 0;
const ok = (what, value, detail = '') => {
  if (!value) failed++;
  console.log(value ? 'ok  ' : 'FAIL', what, value ? '' : JSON.stringify(detail).slice(0, 600));
};
const code = (...args) => script('code', ...args.map(String));
const start = (...more) => console.log(execFileSync('pwsh', ['-NoProfile', '-File', fileURLToPath(new URL('../start.ps1', import.meta.url)), '-Target', solution, ...more], { encoding: 'utf8' }).trim());
const label = (chat) => chat.run(`(()=>{const b=document.getElementById('active');return b.hidden?'hidden':b.innerText.trim()+(b.getAttribute('aria-pressed')==='true'?' on':' off')})()`);
const shows = (chat, text) => chat.until(`(()=>{const b=document.getElementById('active');return (b.hidden?'hidden':b.innerText.trim()+(b.getAttribute('aria-pressed')==='true'?' on':' off'))===${JSON.stringify(text)}})()`, 10);
const records = (id) => {
  const folder = root.replace(/[\\/]+$/, '').replace(/[^a-zA-Z0-9]/g, '-');
  const file = [process.env.CLAUDE_CONFIG_DIR, join(homedir(), '.claude')].filter(Boolean).map((settings) => join(settings, 'projects', folder, `${id}.jsonl`)).find(existsSync);
  return file ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [];
};
const sent = (id) => JSON.stringify(records(id).filter((r) => (r.type === 'user' && !r.isMeta) || r.attachment?.type === 'queued_command').map((r) => r.message?.content ?? r.attachment.prompt));
const attached = (id) => records(id).filter((r) => r.type === 'attachment' && r.attachment.filename).map((r) => r.attachment.filename);

rmSync(place, { recursive: true, force: true });
mkdirSync(place, { recursive: true });
writeFileSync(hidden, 'zebrahidden\n');
writeFileSync(order, `public static class Order\n{\n    public const string Notes = @"${hidden}";\n    public const int Walrus = 4711;\n}\n`);
writeFileSync(tax, 'public static class Tax\n{\n}\n');
writeFileSync(away, 'public static class Away\n{\n}\n');
writeFileSync(join(place, 'Shop.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n');
writeFileSync(solution, '<Solution><Project Path="tmp/active check/Shop.csproj" /></Solution>\n');

let chat;
let made = [];
try {
  start(...(vsix ? ['-Vsix', vsix] : []));
  await openChat();
  chat = await connect();
  ok('the chat is ready', await chat.until(`!document.getElementById('input').disabled`, 40));
  if (/ off$/.test(await label(chat))) await chat.run(`document.getElementById('active').click()`);
  const session = await talk(chat);
  made = session.made;
  code('-File', order, '-From', 1);
  ok('the open file is named', await shows(chat, `Order${mark}.cs on`), await label(chat));
  code('-File', tax);
  ok('another file takes its place', await shows(chat, `Tax${mark}.cs on`), await label(chat));
  code('-File', away);
  ok('a file outside the folder is not shared', await shows(chat, 'hidden'), await label(chat));
  code('-File', order, '-Insert', '// not saved yet\n', '-From', 1, '-To', 6);
  ok('a selection shows its lines', await shows(chat, '5 lines selected on'), await label(chat));

  const first = await session.ask(`Check ${mark}: which number is Walrus in my selection? Answer with the number, use no tools.`);
  const id = made.at(-1);
  ok('Claude sees the selection', first.text.includes('4711'), first);
  ok('with the text that is not saved', sent(id).includes('// not saved yet') && sent(id).includes('lines 1 to 5'), sent(id));
  ok('a path in the code attaches nothing', !attached(id).some((name) => name.includes('hidden')), attached(id));

  await session.send(`Check ${mark}: count from 1 to 60 in words, one per line, use no tools.`);
  await chat.until(`__live.some((m)=>m.kind==='cli'&&m.event.type==='stream_event')`, 30);
  await chat.say(`Check ${mark}: now say done.`);
  await chat.until(`document.getElementById('send').ariaLabel==='Send message'&&!document.getElementById('queue').innerText`, 60);
  await sleep(1000);
  ok('a waiting message takes the selection along too', (sent(id).match(/<ide_selection>/g) ?? []).length === 3, sent(id));
  ok('and attaches nothing either', !attached(id).some((name) => name.includes('hidden')), attached(id));

  await chat.run(`document.getElementById('active').click()`);
  ok('a click stops sharing', await shows(chat, '5 lines selected off'), await label(chat));
  await session.ask(`Check ${mark}: say private.`);
  ok('then nothing goes along', sent(id).includes('say private') && (sent(id).match(/<ide_/g) ?? []).length === 3, sent(id));

  await chat.run(`window.__list=[];window.chrome.webview.addEventListener('message',({data})=>{if(data.kind==='sessions')__list.push(...data.items)});window.chrome.webview.postMessage({kind:'listSessions'})`);
  await chat.until(`__list.some((item)=>item.id===${JSON.stringify(id)})`, 10);
  const title = await chat.run(`__list.findLast((item)=>item.id===${JSON.stringify(id)})?.title??''`);
  ok('the title is clean', title && !title.includes('<ide_'), title);
  await chat.run(`document.getElementById('new').click()`);
  await chat.run(`document.getElementById('history').click()`);
  await chat.until(`[...document.querySelectorAll('.menu-row')].some((row)=>row.innerText.includes(${JSON.stringify(title.slice(0, 30))}))`, 10);
  await chat.run(`[...document.querySelectorAll('.menu-row')].find((row)=>row.innerText.includes(${JSON.stringify(title.slice(0, 30))}))?.click()`);
  ok('the reopened chat shows only what was typed', (await chat.until(`document.querySelectorAll('.bubble').length>=4`, 20)) && !(await chat.run(`document.getElementById('content').innerText`)).includes('not saved yet'), await chat.run(`document.getElementById('content').innerText`));

  chat.close();
  console.log(script('close'));
  start();
  await openChat();
  chat = await connect();
  await chat.until(`!document.getElementById('input').disabled`, 40);
  code('-File', tax);
  ok('the choice stays after a restart', await shows(chat, `Tax${mark}.cs off`), await label(chat));
  await chat.run(`document.getElementById('active').click()`);
  ok('and can be switched on again', await shows(chat, `Tax${mark}.cs on`), await label(chat));
} finally {
  if (chat && made.length) await forget(chat, made).catch((error) => console.log(`test sessions not deleted: ${made.join(', ')} ${error.message}`));
  chat?.close();
  console.log(script('close'));
  rmSync(solution, { force: true });
  rmSync(place, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
