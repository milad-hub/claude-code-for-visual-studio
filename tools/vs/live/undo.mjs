import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { connect, forget, openChat, script, sleep, talk } from '../chat.mjs';

const vsix = process.argv[2];
const root = fileURLToPath(new URL('../../../', import.meta.url));
const place = join(root, 'tmp', 'undo check');
const solution = join(root, 'live-check.slnx');
if (existsSync(solution)) throw new Error(`${solution} is already there.`);

let failed = 0;
const ok = (what, value, detail = '') => {
  if (!value) failed++;
  console.log(value ? 'ok  ' : 'FAIL', what, value ? '' : JSON.stringify(detail).slice(0, 700));
};
const file = (name) => join(place, name);
const text = (name) => readFileSync(file(name), 'utf8');
const names = ['Order.cs', 'Tax.cs', 'Moved.cs', 'Typed.cs'];
const original = '\uFEFFpublic static class Sample   \r\n{\r\n    public const int Price = 3;\r\n    public const int Rate = 4;\r\n}\r\n';

rmSync(place, { recursive: true, force: true });
mkdirSync(place, { recursive: true });
for (const name of names) writeFileSync(file(name), original);
writeFileSync(join(place, 'Shop.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n');
writeFileSync(solution, '<Solution><Project Path="tmp/undo check/Shop.csproj" /></Solution>\n');

let chat;
let made = [];
try {
  console.log(execFileSync('pwsh', ['-NoProfile', '-File', fileURLToPath(new URL('../start.ps1', import.meta.url)), '-Target', solution, ...(vsix ? ['-Vsix', vsix] : [])], { encoding: 'utf8' }).trim());
  await openChat();
  chat = await connect();
  ok('the chat is ready', await chat.until(`!document.getElementById('input').disabled`, 40));
  const session = await talk(chat);
  made = session.made;
  await session.post({ kind: 'setMode', value: 'acceptEdits' });
  const row = (name) => `[...document.querySelectorAll('.menu-changes .menu-row')].find((el)=>el.querySelector('.menu-label').textContent==='${name}')`;
  const note = (name) => chat.run(`${row(name)}?.querySelector('.change-note')?.textContent??''`);
  const undo = (name) => chat.run(`${row(name)}.querySelector('.undo-change').click()`);
  const noted = (name, what) => chat.until(`${row(name)}?.querySelector('.change-note')?.textContent===${JSON.stringify(what)}`, 10);
  const list = async (nth, count) => {
    await chat.run(`document.querySelectorAll('.turn-changes')[${nth}].click()`);
    return chat.until(`document.querySelectorAll('.menu-changes:not(.leaving) .menu-row').length===${count}`, 10);
  };

  const all = names.map((name) => `"tmp/undo check/${name}"`).join(', ');
  const first = await session.ask(`Read ${all}. In each of them change "Price = 3" to "Price = 5" with one Edit per file. Then use Write to create "tmp/undo check/New.txt" with the content "hello". Then edit Order.cs once more: "Rate = 4" to "Rate = 6". Use only Read, Edit and Write. Answer with "done".`, 120);
  ok('Claude edits', /Price = 5/.test(text('Order.cs')) && /Rate = 6/.test(text('Order.cs')) && existsSync(file('New.txt')), first);
  ok('the line names five files', await chat.until(`document.querySelector('.turn-changes')?.textContent==='5 files changed'`, 10), await chat.run(`document.querySelector('.turn-changes')?.textContent`));
  ok('the list has five files', await list(0, 5), await chat.run(`document.querySelector('.menu-changes')?.innerText`));
  await chat.run(`${row('Order.cs')}.click()`);
  await sleep(1500);
  ok('a click compares', /ClaudeCodeUnofficial.*[\\\\]before[\\\\]Order\.cs/.test(script('code', '-Documents')), [script('code', '-Documents').split(/\r?\n/).filter((name) => /Unofficial|undo check/.test(name)), await chat.run(`document.getElementById('notice').innerText+JSON.stringify(__live.filter((m)=>m.kind==='error'))`)]);

  await undo('Order.cs');
  ok('two edits are undone at once', await noted('Order.cs', 'undone'), await note('Order.cs'));
  ok('byte for byte', text('Order.cs') === original, text('Order.cs'));
  ok('the other files stay', /Price = 5/.test(text('Tax.cs')) && existsSync(file('New.txt')));

  writeFileSync(file('Moved.cs'), text('Moved.cs').replace('Sample', 'Mine'));
  await undo('Moved.cs');
  ok('a file changed since is refused', await chat.until(`/changed since/.test(document.getElementById('notice').innerText)`, 10), await chat.run(`document.getElementById('notice').innerText`));
  ok('and keeps the change', /Mine/.test(text('Moved.cs')) && /Price = 5/.test(text('Moved.cs')), text('Moved.cs'));

  script('code', '-File', file('Typed.cs'), '-Insert', '// not saved\n');
  await undo('Typed.cs');
  ok('unsaved text is refused', await chat.until(`/unsaved changes in the editor/.test(document.getElementById('notice').innerText)`, 10), await chat.run(`document.getElementById('notice').innerText`));
  ok('and the file stays', /Price = 5/.test(text('Typed.cs')), text('Typed.cs'));

  await undo('New.txt');
  ok('a new file asks first', existsSync(file('New.txt')) && (await chat.run(`/Recycle Bin/.test(${row('New.txt')}.innerText)`)));
  await undo('New.txt');
  ok('then it is gone', (await noted('New.txt', 'undone')) && !existsSync(file('New.txt')), await note('New.txt'));
  await chat.run(`document.querySelector('.turn-changes').click()`);

  const second = await session.ask('Read "tmp/undo check/Order.cs" again and change "Price = 3" to "Price = 7" with one Edit. Answer with "done".', 60);
  ok('Claude goes on with the undone file', /Price = 7/.test(text('Order.cs')), second);
  await chat.until(`document.querySelectorAll('.turn-changes').length===2`, 10);
  ok('the second reply lists one file', await list(1, 1), await chat.run(`document.querySelector('.menu-changes')?.innerText`));
  await undo('Order.cs');
  ok('and is undone alone', (await noted('Order.cs', 'undone')) && text('Order.cs') === original && /Price = 5/.test(text('Tax.cs')), text('Order.cs'));
} catch (error) {
  failed++;
  console.log(error);
} finally {
  const last = await chat?.run(`window.__live?.findLast((m)=>m.kind==='cli'&&m.event.session_id)?.event.session_id??''`).catch(() => '');
  if (last && !made.includes(last)) made.push(last);
  if (chat && made.length) await forget(chat, made).catch((error) => console.log(`test sessions not deleted: ${made.join(', ')} ${error.message}`));
  chat?.close();
  console.log(script('close'));
  rmSync(solution, { force: true });
  rmSync(place, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
