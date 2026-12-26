import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { connect, openChat, script, sleep } from '../chat.mjs';
import { check } from '../setup.mjs';

const pid = () => Number(readFileSync(fileURLToPath(new URL('../../../tmp/test-vs.pid', import.meta.url)), 'utf8'));
const state = async () => {
  await sleep(4000);
  const query = `$all=Get-CimInstance Win32_Process;$now=@(${pid()});$found=@();while($now){$now=@($all|Where-Object{$_.ParentProcessId -in $now -and $_.ProcessId -notin $found.ProcessId});$found+=$now;$now=@($now.ProcessId)};"$((Get-Process -Id ${pid()}).PrivateMemorySize64)|$(@($found|Where-Object Name -eq 'claude.exe').Count)"`;
  const [bytes, claude] = execFileSync('powershell.exe', ['-NoProfile', '-Command', query], { encoding: 'utf8', timeout: 60_000 }).trim().split('|').map(Number);
  return { mb: Math.round(bytes / 1e6), claude };
};
const ready = `!document.getElementById('input').disabled&&__ready.length>0`;
const listen = `window.__ready=[];window.chrome.webview.addEventListener('message',({data})=>{if(data.kind==='cli'&&String(data.event.response?.request_id).startsWith('initialize'))__ready.push(1)})`;

await check('speed check', {}, async ({ chat, ok }) => {
  await chat.run(listen);
  const times = [];
  const again = async (count) => {
    for (let i = 0; i < count; i++) {
      const began = Date.now();
      await chat.run(`__ready.length=0;document.getElementById('new').click()`);
      if (!(await chat.until(ready, 30))) throw new Error('A new chat did not start.');
      times.push(Date.now() - began);
    }
  };
  await again(5);
  const before = await state();
  await again(15);
  const after = await state();
  console.log(`     new chat ready after ${times.toSorted((a, b) => a - b)[10]} ms (middle of 20), Visual Studio ${before.mb} MB, after 15 more ${after.mb} MB`);
  ok('new chats leave no claude behind', after.claude <= before.claude, [before, after]);
  ok('new chats do not fill the memory', after.mb < before.mb + 60, [before, after]);

  chat.close();
  const reopen = async (count) => {
    for (let i = 0; i < count; i++) {
      const closed = script('code', '-CloseChats');
      if (closed !== '1 chats closed') console.log(`     ${closed}`);
      if (closed.startsWith('0 ')) throw new Error('The chat was not closed.');
      await openChat();
      const next = await connect();
      if (!(await next.until(`!document.getElementById('input').disabled`, 40))) throw new Error('The chat did not open again.');
      next.close();
    }
  };
  await reopen(2);
  const opened = await state();
  await reopen(6);
  const reopened = await state();
  console.log(`     Visual Studio ${opened.mb} MB, after opening the chat 6 more times ${reopened.mb} MB`);
  ok('a closed chat leaves no claude behind', reopened.claude <= 1, [opened, reopened]);
  ok('a closed chat gives its memory back', reopened.mb < opened.mb + 60, [opened, reopened]);
});
