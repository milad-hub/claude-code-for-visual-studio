import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, symlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { connect, openChat, script, sleep } from '../chat.mjs';

const [folder, vsix] = process.argv.slice(2);
if (!folder) throw new Error('Give the solution or folder to open, and the package if it should be installed.');
const tmp = fileURLToPath(new URL('../../../tmp/', import.meta.url));
const runtime = join(tmp, 'webview2-runtime');
const installed = 'C:/Program Files (x86)/Microsoft/EdgeWebView/Application';
const version = readdirSync(installed).filter((name) => existsSync(join(installed, name, 'msedgewebview2.exe'))).at(-1);

let failed = 0;
const ok = (name, value, detail = '') => {
  if (!value) failed++;
  console.log(value ? 'ok  ' : 'FAIL', name, value ? '' : detail);
};
const problem = (...args) => JSON.parse(script('problem', ...args));
const shown = async (seconds = 20) => {
  let found = { shown: false };
  for (const end = Date.now() + seconds * 1000; Date.now() < end && !found.shown; await sleep(300)) found = problem();
  return found;
};
const page = async (test, seconds = 40) => {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(400))
    try {
      const chat = await connect();
      if (await chat.run(test)) return chat;
      chat.close();
    } catch {}
  return null;
};
const ready = `document.readyState==='complete'&&!document.getElementById('input').disabled`;
const back = `${ready}&&document.querySelector('.turn')&&/pear/i.test(document.getElementById('content').innerText)`;
const killBrowser = () => execFileSync('powershell.exe', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -like '*${join(tmp, 'webview2')}\\*' -and $_.CommandLine -notlike '*--type=*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; $_.ProcessId }`], { encoding: 'utf8' }).trim();

if (existsSync(runtime)) rmdirSync(runtime);
mkdirSync(runtime);
console.log(execFileSync('pwsh', ['-NoProfile', '-File', fileURLToPath(new URL('../start.ps1', import.meta.url)), '-Target', folder, ...(vsix ? ['-Vsix', vsix] : [])], { encoding: 'utf8', env: { ...process.env, WEBVIEW2_BROWSER_EXECUTABLE_FOLDER: runtime } }).trim());

for (let i = 0; i < 12 && !problem().shown; i++) {
  try {
    script('command', '-Command', 'View.ClaudeCode');
  } catch {}
  await sleep(2000);
}
let message = await shown();
ok('a missing WebView2 is named', /WebView2, and it was not found.*choose Retry/.test(message.text), JSON.stringify(message));
ok('with a download link, and Retry works with the keyboard', message.link && message.keyboard, JSON.stringify(message));
if (message.active) ok('Retry has the focus', message.focused, JSON.stringify(message));
else console.log('skip Retry has the focus: the test Visual Studio is not in front');
problem('-Retry');
ok('it is shown again while nothing changed', (await shown()).shown);

rmdirSync(runtime);
symlinkSync(join(installed, version), runtime, 'junction');
problem('-Retry');
let chat = await page(ready);
ok('Retry opens the chat', chat);
ok('the message is gone', !problem().shown);

const listen = `window.__live=[];window.chrome.webview.addEventListener('message',(e)=>__live.push(e.data));`;
await chat.run(listen);
await chat.run(`window.chrome.webview.postMessage({kind:'setModel',value:'haiku'})`);
await chat.say('Answer with the single word pear.');
ok('a reply', await chat.until(`document.getElementById('working').hidden&&document.querySelectorAll('.turn').length>0&&/pear/i.test([...document.querySelectorAll('.turn')].at(-1).innerText.replace('Answer with the single word pear.',''))`, 60));
const session = await chat.run(`__live.findLast((m)=>m.kind==='cli'&&m.event.subtype==='init')?.event.session_id`);
await sleep(1000);
chat.close();

ok('one browser was ended', /^\d+$/.test(killBrowser()));
message = await shown();
ok('an ended browser is named', /browser part of the chat stopped/.test(message.text), JSON.stringify(message));
problem('-Retry');
chat = await page(back);
ok('Retry brings the session back', chat);

void chat?.send('Page.crash');
await sleep(1500);
chat = await page(back);
ok('an ended page comes back by itself, with the session', chat && !problem().shown);
void chat?.send('Page.crash');
ok('the second time there is a message', (await shown()).shown);

script('command', '-Command', 'Window.CloseToolWindow');
await sleep(1000);
script('command', '-Command', 'View.ClaudeCode');
chat = await page(ready);
ok('the panel can be closed with the message shown, and opens again', chat && !problem().shown);

const log = readFileSync(join(tmp, 'activity.xml'));
const entries = log.toString(log[0] === 0xff ? 'utf16le' : 'utf8');
ok('the activity log has the errors, without message text', /WebView2RuntimeNotFoundException/.test(entries) && /BrowserProcessExited/.test(entries) && !/single word pear/.test(entries));

if (chat && session) {
  await chat.run(listen);
  await chat.run(`document.getElementById('new').click()`);
  await sleep(1500);
  await chat.run(`window.chrome.webview.postMessage({kind:'listSessions'})`);
  await chat.until(`__live.some((m)=>m.kind==='sessions')`, 10);
  await chat.run(`window.chrome.webview.postMessage({kind:'sessionAction',action:'delete',archived:false,items:__live.findLast((m)=>m.kind==='sessions').items.filter((item)=>item.id===${JSON.stringify(session)}).map(({id,version})=>({id,version}))})`);
  await chat.until(`__live.some((m)=>m.kind==='sessionDone')`, 10);
  console.log(await chat.run(`(__live.find((m)=>m.kind==='sessionDone')?.done.length??0)+' of 1 test sessions deleted'`));
  chat.close();
}
rmdirSync(runtime);
process.exit(failed ? 1 : 0);
