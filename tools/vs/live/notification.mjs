import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep } from '../chat.mjs';
import { check } from '../setup.mjs';

await check('notification check', {}, async ({ chat, session, ok, place }) => {
  const isOn = () => chat.run(`!!JSON.parse(localStorage.getItem('preferences')??'{}').notify`);
  const flip = async () => {
    await chat.run(`document.getElementById('commands').click()`);
    await sleep(500);
    await chat.run(`[...document.querySelectorAll('[role=option]')].find((row)=>row.innerText.includes('Notify me when Claude needs you')).click()`);
    await sleep(300);
    await chat.run(`document.getElementById('commands').click()`);
  };
  const before = await isOn();
  if (!before) await flip();
  ok('the setting is on', await isOn());
  const ready = join(place, 'ready');
  const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL('../notification.ps1', import.meta.url)), '-Text', 'Claude is done', '-Ready', ready]);
  let text = '';
  child.stdout.on('data', (data) => (text += data));
  child.stderr.on('data', (data) => (text += data));
  const done = new Promise((resolve) => child.on('close', resolve));
  for (let i = 0; i < 100 && !existsSync(ready); i++) await sleep(150);
  await session.ask('Answer with ok.');
  await done;
  ok('a click on the notification brings Visual Studio back from the taskbar', text.trim() === 'pressed, minimized: False, in front: True', text);
  ok('and the message box has the focus', await chat.until(`document.hasFocus()&&document.activeElement.id==='input'`, 5));
  if (!before) await flip();
  ok('the setting is as before', (await isOn()) === before);
});
