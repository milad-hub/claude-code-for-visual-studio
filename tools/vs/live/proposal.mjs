import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { connect, forget, openChat, script, sleep, talk } from '../chat.mjs';

const vsix = process.argv[2];
const root = fileURLToPath(new URL('../../../', import.meta.url));
const place = join(root, 'tmp', 'proposal check');
const solution = join(root, 'live-check.slnx');
if (existsSync(solution)) throw new Error(`${solution} is already there.`);

let failed = 0;
const ok = (what, value, detail = '') => {
  if (!value) failed++;
  console.log(value ? 'ok  ' : 'FAIL', what, value ? '' : JSON.stringify(detail).slice(0, 700));
};
const code = (...args) => script('code', ...args.map(String));
const type = (find, replace) => code('-Find', find, '-Replace', replace);
const file = (name) => join(place, name);
const text = (name) => readFileSync(file(name), 'utf8');

rmSync(place, { recursive: true, force: true });
mkdirSync(place, { recursive: true });
writeFileSync(file('Order.cs'), '\uFEFFpublic static class Order   \r\n{\r\n    public const int Price = 3;\r\n    public const int Tax = 3;\r\n}\r\n');
for (const name of ['Closed.cs', 'Moved.cs', 'Unsaved.cs', 'Again.cs']) writeFileSync(file(name), 'public static class Sample\n{\n    public const int Price = 3;\n}\n');
writeFileSync(join(place, 'Shop.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n');
writeFileSync(solution, '<Solution><Project Path="tmp/proposal check/Shop.csproj" /></Solution>\n');

let chat;
let made = [];
try {
  console.log(execFileSync('pwsh', ['-NoProfile', '-File', fileURLToPath(new URL('../start.ps1', import.meta.url)), '-Target', solution, ...(vsix ? ['-Vsix', vsix] : [])], { encoding: 'utf8' }).trim());
  await openChat();
  chat = await connect();
  ok('the chat is ready', await chat.until(`!document.getElementById('input').disabled`, 40));
  const session = await talk(chat);
  made = session.made;
  await session.post({ kind: 'setMode', value: 'default' });
  const note = () => chat.run(`document.querySelector('.card-edited')?.textContent??'no card'`);
  const card = () => chat.until(`!!document.querySelector('.card-edited')&&!document.querySelector('.card').inert`, 60);
  const ready = async (find) => {
    let problem = '';
    for (let i = 0; i < 6; i++) {
      try {
        return code('-Find', find);
      } catch (error) {
        problem = String(error.stderr);
        await sleep(500);
      }
    }
    throw new Error(`The diff window did not open. ${problem.slice(0, 1500)}`);
  };
  const press = (n) => chat.run(`document.querySelectorAll('.card .choice')[${n}].click()`);
  const edit = async (name, more = '') => {
    await session.send(`In "tmp/proposal check/${name}" change Price from 3 to 4 with one Edit. ${more}Then say in one line what Price is now. If the edit fails, do not try again.`);
    ok(`${name}: Claude asks`, await card(), await chat.run(`document.body.innerText.slice(-600)`));
    await ready('Price = 4');
  };

  await edit('Order.cs');
  ok('nothing typed, no note', (await note()) === '', await note());
  type('Price = 4', 'Price = 42');
  ok('typing shows in the card', await chat.until(`/You changed this edit/.test(document.querySelector('.card-edited')?.textContent)`, 10), await note());
  type('Price = 42', 'Price = 4');
  ok('typing it back removes the note', await chat.until(`document.querySelector('.card-edited')?.textContent===''`, 10), await note());
  type('Price = 4', 'Price = 42');
  type('Tax = 3', 'Tax = 9;\n    public const int Extra = 1');
  await chat.run(`document.querySelector('.open-diff').click()`);
  await sleep(1000);
  ok('a click on the file keeps the text', /You changed/.test(await note()), await note());
  await press(0);
  const first = await session.answer();
  ok('the typed text is written, with BOM, line endings and spaces', text('Order.cs') === '\uFEFFpublic static class Order   \r\n{\r\n    public const int Price = 42;\r\n    public const int Tax = 9;\r\n    public const int Extra = 1;\r\n}\r\n', text('Order.cs'));
  ok('Claude knows about it', /42/.test(first.text) && /user modified/i.test(first.list), first);

  await edit('Closed.cs');
  type('Price = 4', 'Price = 42');
  await chat.run(`document.querySelector('.open-diff').click()`);
  await sleep(1000);
  script('command', '-Command', 'Window.CloseDocumentWindow');
  ok('closing the window drops the text and says so', await chat.until(`/is closed/.test(document.querySelector('.card-edited')?.textContent)`, 10), await note());
  ok('and writes nothing', /Price = 3;/.test(text('Closed.cs')), text('Closed.cs'));
  await press(0);
  await session.answer();
  ok('Yes then uses the edit of Claude', /Price = 4;/.test(text('Closed.cs')), text('Closed.cs'));

  await edit('Moved.cs');
  type('Price = 4', 'Price = 42');
  const other = text('Moved.cs').replace('Sample', 'Other');
  writeFileSync(file('Moved.cs'), other);
  await press(0);
  ok('a file that changed meanwhile stops it', await chat.until(`/changed after this proposal/.test(document.getElementById('notice').innerText)&&!document.querySelector('.card').inert`, 10), await chat.run(`document.body.innerText.slice(-600)`));
  ok('and nothing is written', text('Moved.cs') === other, text('Moved.cs'));
  await press(await chat.run(`document.querySelectorAll('.card .choice').length-1`));
  await session.answer(30);

  await edit('Unsaved.cs');
  type('Price = 4', 'Price = 42');
  code('-File', file('Unsaved.cs'), '-Insert', '// not saved\n');
  await press(0);
  ok('unsaved text in the editor stops it too', await chat.until(`/unsaved changes in the editor/.test(document.getElementById('notice').innerText)&&!document.querySelector('.card').inert`, 10), await chat.run(`document.body.innerText.slice(-600)`));
  ok('and the file stays as it was', /Price = 3;/.test(text('Unsaved.cs')), text('Unsaved.cs'));
  await press(await chat.run(`document.querySelectorAll('.card .choice').length-1`));
  await session.answer(30);

  await edit('Again.cs');
  type('Price = 4', 'Price = 42');
  await press(1);
  await session.answer();
  ok('"allow all edits" uses the typed text too', /Price = 42;/.test(text('Again.cs')), text('Again.cs'));
} catch (error) {
  failed++;
  console.log(error);
} finally {
  const last = await chat?.run(`window.__live?.findLast((m)=>m.kind==='cli'&&m.event.session_id)?.event.session_id??''`).catch(() => '');
  if (last && !made.includes(last)) made.push(last);
  await chat?.run(`document.querySelector('.card .choice:last-of-type')?.click()`).catch(() => {});
  await chat?.until(`document.getElementById('send').ariaLabel!=='Stop'`, 20).catch(() => {});
  if (chat && made.length) await forget(chat, made).catch((error) => console.log(`test sessions not deleted: ${made.join(', ')} ${error.message}`));
  chat?.close();
  console.log(script('close'));
  rmSync(solution, { force: true });
  rmSync(place, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
