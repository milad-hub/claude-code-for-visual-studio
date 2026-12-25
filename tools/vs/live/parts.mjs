import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { connect, forget, openChat, script, sleep, talk } from '../chat.mjs';

const vsix = process.argv[2];
const root = fileURLToPath(new URL('../../../', import.meta.url));
const place = join(root, 'tmp', 'parts check');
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
const original = '\uFEFFpublic static class Order\r\n{\r\n    public const int Price = 1;\r\n    public const int Rate = 2;\r\n    public const int Tax = 3;\r\n    public const int Total = 4;\r\n    public const int Last = 5;\r\n}\r\n';
for (const name of ['Order.cs', 'Typed.cs', 'Closed.cs']) writeFileSync(file(name), original);
writeFileSync(join(place, 'Shop.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n');
writeFileSync(solution, '<Solution><Project Path="tmp/parts check/Shop.csproj" /></Solution>\n');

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
  const tick = (n) => chat.run(`document.querySelectorAll('.part input')[${n}].click()`);
  const shows = async (find) => {
    for (let i = 0; i < 20; i++) {
      const all = code('-Find', 'public').replaceAll('\r', '');
      if (all.includes(find)) return all;
      await sleep(250);
    }
    return '';
  };
  const lines = (price, tax, last) => Object.entries({ Price: price, Rate: 2, Tax: tax, Total: 4, Last: last }).map(([name, value]) => `    public const int ${name} = ${value};`).join('\n');
  const edit = async (name) => {
    await session.send(`Edit "tmp/parts check/${name}" with one single Edit call. old_string:\n\n${lines(1, 3, 5)}\n\nnew_string:\n\n${lines(10, 30, 50)}\n\nThen say in one line what Price, Tax and Last are now. If the edit fails, do not try again.`);
    ok(`${name}: the card has three parts`, (await card()) && (await chat.run(`document.querySelectorAll('.part input').length`)) === 3, await chat.run(`document.body.innerText.slice(-900)`));
    await ready('Price = 10');
  };
  const yes = () => chat.run(`document.querySelector('.card .choice span').textContent`);

  await edit('Order.cs');
  await tick(1);
  ok('the button counts', (await yes()) === 'Yes, 2 of 3 parts', await yes());
  ok('the diff follows', (await shows('Tax = 3;')).includes('Price = 10;'));
  ok('that is no typed text', (await note()) === '', await note());
  for (const n of [1, 0, 1, 1]) await tick(n);
  ok('quick clicks end on the last state', /Tax = 30;[^]*Last = 50/.test(await shows('Price = 1;')), code('-Find', 'public'));
  await press(0);
  const first = await session.answer();
  ok('only the ticked parts are written, line endings and BOM stay', text('Order.cs') === original.replace('Tax = 3;', 'Tax = 30;').replace('Last = 5;', 'Last = 50;'), text('Order.cs'));
  ok('Claude knows', /user modified/i.test(first.list), first);

  await edit('Typed.cs');
  await tick(0);
  await shows('Price = 1;');
  type('Tax = 30', 'Tax = 31');
  ok('typed text turns the boxes off', await chat.until(`[...document.querySelectorAll('.part input')].every((box)=>box.disabled)&&/You changed/.test(document.querySelector('.card-edited').textContent)`, 10), await note());
  type('Tax = 31', 'Tax = 30');
  ok('typing it back turns them on', await chat.until(`[...document.querySelectorAll('.part input')].every((box)=>!box.disabled)`, 10), await note());
  type('Tax = 30', 'Tax = 31');
  await chat.until(`document.querySelector('.part input').disabled`, 10);
  await press(0);
  await session.answer();
  ok('the typed text is written with the ticked parts', text('Typed.cs') === original.replace('Tax = 3;', 'Tax = 31;').replace('Last = 5;', 'Last = 50;'), text('Typed.cs'));

  await edit('Closed.cs');
  script('command', '-Command', 'Window.CloseDocumentWindow');
  await tick(2);
  await press(0);
  await session.answer();
  ok('it works without the diff window', text('Closed.cs') === original.replace('Price = 1;', 'Price = 10;').replace('Tax = 3;', 'Tax = 30;'), text('Closed.cs'));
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
