import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { sleep } from '../chat.mjs';
import { check } from '../setup.mjs';

async function watch(place, seconds) {
  const ready = join(place, 'ready');
  rmSync(ready, { force: true });
  const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL('../flashes.ps1', import.meta.url)), '-Seconds', String(seconds), '-Ready', ready]);
  let text = '';
  child.stdout.on('data', (data) => (text += data));
  child.stderr.on('data', (data) => (text += data));
  const done = new Promise((resolve) => child.on('close', () => resolve(text.trim())));
  for (let i = 0; i < 100 && !existsSync(ready); i++) await sleep(150);
  return () => done;
}

await check('flash check', {}, async ({ chat, session, ok, place }) => {
  const reply = await watch(place, 30);
  await session.ask('Answer with ok.');
  const first = await reply();
  ok('a finished reply flashes the taskbar button', /flashes: [1-9]/.test(first), first);

  await sleep(6000);
  const stopped = await watch(place, 12);
  await session.send('Write 60 short sentences about trees. Use no tools.');
  ok('Claude writes', await chat.until(`__live.some((m)=>m.event?.type==='stream_event'&&m.event.event.delta?.text)`, 20));
  await chat.run(`document.getElementById('send').click()`);
  ok('it stops', (await session.answer(10)).done);
  const second = await stopped();
  ok('a stopped reply does not flash', second === 'flashes: 0', second);
});
