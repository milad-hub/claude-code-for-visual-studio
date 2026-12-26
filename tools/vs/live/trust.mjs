import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { script } from '../chat.mjs';
import { check, solution } from '../setup.mjs';

const strange = mkdtempSync(join(tmpdir(), 'trust-check-'));
writeFileSync(join(strange, 'Strange.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n');
writeFileSync(join(strange, 'Strange.slnx'), '<Solution><Project Path="Strange.csproj" /></Solution>\n');
process.on('exit', () => rmSync(strange, { recursive: true, force: true }));

await check('trust check', { 'Note.txt': 'Hello\n' }, async ({ chat, session, ok }) => {
  const { run, until } = chat;
  script('command', '-Solution', join(strange, 'Strange.slnx'));
  await until(`/This chat stays in/.test(document.getElementById('notice').innerText)`, 20);
  await run(`location.reload()`);
  ok('the page asks for trust', await until(`document.readyState==='complete'&&!!document.querySelector('.setup button')&&document.getElementById('input').disabled`, 20));
  ok('and shows no refusal of its own', !/Trust this folder first/.test(await run(`document.getElementById('notice').innerText`)));
  await run(`window.__live=[];window.chrome.webview.addEventListener('message',(e)=>__live.push(e.data))`);
  await session.post({ kind: 'start' });
  ok('a start is refused without it', await until(`__live.some((m)=>m.kind==='error'&&m.text==='Trust this folder first.')`, 10));
  ok('and nothing has started', !(await run(`__live.some((m)=>m.kind==='started'||m.kind==='cli')`)));
  script('command', '-Solution', solution);
  await until(`!!document.querySelector('.setup button')`, 5);
  await run(`location.reload()`);
  ok('the trusted folder starts as before', await until(`document.readyState==='complete'&&!document.getElementById('input').disabled`, 40));
});
