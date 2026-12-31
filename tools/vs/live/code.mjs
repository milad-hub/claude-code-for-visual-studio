import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { connect, forget, openChat, script, sleep } from '../chat.mjs';

const vsix = process.argv[2];
const root = fileURLToPath(new URL('../../../', import.meta.url));
const place = join(root, 'tmp', 'code check');
const solution = join(root, 'live-check.slnx');
if (existsSync(solution)) throw new Error(`${solution} is already there.`);
const name = `Order${randomBytes(4).toString('hex')}.cs`;
const file = join(place, name);

let failed = 0;
const ok = (what, value, detail = '') => {
  if (!value) failed++;
  console.log(value ? 'ok  ' : 'FAIL', what, value ? '' : JSON.stringify(detail).slice(0, 600));
};
const code = (...args) => script('code', ...args.map(String));
const command = (text) => script('command', '-Command', text);
const menu = 'EditorContextMenus.CodeWindow.ClaudeCode.';

rmSync(place, { recursive: true, force: true });
mkdirSync(place, { recursive: true });
writeFileSync(file, 'public static class Order\n{\n    public static int Total(int price)\n    {\n        return price * 2;\n    }\n}\n');
writeFileSync(join(place, 'Shop.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n');
writeFileSync(solution, '<Solution><Project Path="tmp/code check/Shop.csproj" /></Solution>\n');

const chats = [];
try {
  console.log(execFileSync('pwsh', ['-NoProfile', '-File', fileURLToPath(new URL('../start.ps1', import.meta.url)), '-Target', solution, ...(vsix ? ['-Vsix', vsix] : [])], { encoding: 'utf8' }).trim());
  await openChat();
  let chat = await connect();
  ok('the chat is ready', await chat.until(`!document.getElementById('input').disabled`, 40));
  await chat.run(`localStorage.setItem('preferences',JSON.stringify({...JSON.parse(localStorage.getItem('preferences')??'{}'),model:'haiku'}))`);
  chat.close();
  await sleep(2000);
  let open = true;
  for (let i = 0; i < 6 && open; i++) {
    open = code('-CloseChats') !== '0 chats closed';
    await sleep(1000);
  }
  ok('no chat is open', !open && !(await connect().catch(() => null)));
  code('-File', file, '-Insert', '// VAT is 9 percent\n', '-From', 4, '-To', 8);
  ok('the menu has the six commands', code('-Menu').split(/\r?\n/).join() === 'Add to Chat,Explain,Fix,Review,Write Tests,Document', code('-Menu'));
  command(`${menu}Explain`);
  for (let i = 0; i < 40 && !chats.length; i++) {
    await sleep(500);
    try {
      chats.push(await connect());
    } catch {}
  }
  chat = chats[0];
  const text = (page) => page.run(`document.getElementById('input').value`);
  const has = (page, value) => page.until(`document.getElementById('input').value===${JSON.stringify(value)}`, 10);
  ok('Explain opens a chat and sends the lines', await chat.until(`document.querySelector('.bubble')?.innerText.trim()===${JSON.stringify(`Explain this code: [@${name}:4-7]`)}`, 30), await chat.run(`document.body.innerText`));
  ok('the file was saved first', readFileSync(file, 'utf8').includes('VAT is 9 percent'));
  ok('Claude answers about these lines', await chat.until(`document.getElementById('send').ariaLabel==='Send message'&&/Total|price/.test(document.getElementById('content').innerText.split(${JSON.stringify(`${name}:4-7]`)}).pop())`, 60), await chat.run(`document.getElementById('content').innerText`));

  code('-File', file, '-From', 6);
  command(`${menu}AddtoChat`);
  ok('without a selection the whole file is added', await has(chat, `[@${name}] `), await text(chat));
  code('-File', file, '-From', 2, '-To', 4);
  command(`${menu}AddtoChat`);
  ok('a selection is added with its lines and not sent', (await has(chat, `[@${name}] [@${name}:2-3] `)) && (await chat.run(`document.querySelectorAll('.bubble').length`)) === 1, await text(chat));

  code('-File', file, '-From', 1);
  await chat.run(`document.querySelector('.bubble a.file-link').click()`);
  await sleep(1500);
  ok('a click on the link selects the lines', code().startsWith('4-7 '), code());

  command('View.NewClaudeCodeChat');
  for (let i = 0; i < 40 && chats.length < 2; i++) {
    await sleep(500);
    for (const index of [0, 1])
      try {
        const page = await connect(index);
        if ((await page.run(`document.querySelectorAll('.bubble').length`)) === 0 && (await page.until(`!document.getElementById('input').disabled`, 10))) {
          chats.push(page);
          break;
        }
        page.close();
      } catch {}
  }
  const second = chats[1];
  const before = await text(chat);
  code('-File', file, '-From', 3);
  command(`${menu}AddtoChat`);
  ok('the chat used last gets it', !!second && (await has(second, `[@${name}] `)) && (await text(chat)) === before, [await text(second), await text(chat)]);
  command('View.ClaudeCodeforVisualStudio');
  await sleep(1000);
  code('-File', file, '-From', 3, '-To', 4);
  command(`${menu}AddtoChat`);
  ok('and after a change the other one', await has(chat, `${before}[@${name}:3] `), [await text(second), await text(chat)]);
} finally {
  if (chats.length) {
    const chat = chats[0];
    await chat.run(`window.__list=[];window.chrome.webview.addEventListener('message',({data})=>{if(data.kind==='sessions')__list.push(...data.items)});window.chrome.webview.postMessage({kind:'listSessions'})`);
    await chat.until(`__list.some((item)=>item.title.includes(${JSON.stringify(name)}))`, 10);
    await forget(chat, [...new Set(await chat.run(`__list.filter((item)=>item.title.includes(${JSON.stringify(name)})).map((item)=>item.id)`))]);
    for (const page of chats) page.close();
  }
  console.log(script('close'));
  rmSync(solution, { force: true });
  rmSync(place, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
