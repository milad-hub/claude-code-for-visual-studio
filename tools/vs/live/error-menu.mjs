import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { connect, forget, openChat, script, sleep, talk } from '../chat.mjs';

const vsix = process.argv[2];
const root = fileURLToPath(new URL('../../../', import.meta.url));
const place = join(root, 'tmp', 'menu check');
const solution = join(root, 'live-check.slnx');
if (existsSync(solution)) throw new Error(`${solution} is already there.`);

let failed = 0;
const ok = (what, value, detail = '') => {
  if (!value) failed++;
  console.log(value ? 'ok  ' : 'FAIL', what, value ? '' : JSON.stringify(detail).slice(0, 900));
};
const command = (text) => script('command', '-Command', text);
const menu = 'OtherContextMenus.ErrorList.';
const rows = (match) => script('rows', ...(match ? ['-Match', match] : []));
const refused = (text) => {
  try {
    command(text);
    return false;
  } catch {
    return true;
  }
};

rmSync(place, { recursive: true, force: true });
mkdirSync(place, { recursive: true });
writeFileSync(join(place, 'Shop.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net10.0</TargetFramework></PropertyGroup><Target Name="Gone" BeforeTargets="BeforeBuild"><Warning Code="GONE1" File="$(MSBuildProjectDirectory)\\Gone.cs" Text="This file was deleted" /></Target></Project>\n');
writeFileSync(join(place, 'Order.cs'), 'public static class Order\n{\n    public static int Total(int price) => price * taxRate;\n}\n');
writeFileSync(join(place, 'Tax.cs'), 'public static class Tax\n{\n    public static int Rate => missingRate;\n}\n');
writeFileSync(solution, '<Solution><Project Path="tmp/menu check/Shop.csproj" /></Solution>\n');

let chat;
let sessions = [];
try {
  console.log(execFileSync('pwsh', ['-NoProfile', '-File', fileURLToPath(new URL('../start.ps1', import.meta.url)), '-Target', solution, ...(vsix ? ['-Vsix', vsix] : [])], { encoding: 'utf8' }).trim());
  await openChat();
  chat = await connect();
  const { run, until } = chat;
  ok('the chat is ready', await until(`!document.getElementById('input').disabled`, 40));
  const { answer, made, post } = await talk(chat);
  sessions = made;
  await post({ kind: 'setMode', value: 'acceptEdits' });
  const box = () => run(`document.getElementById('input').value`);
  const empty = () => run(`(()=>{const i=document.getElementById('input');i.value='';i.dispatchEvent(new Event('input'))})()`);
  const filled = async () => ((await until(`document.getElementById('input').value`, 10)), box());

  await sleep(5000);
  command('View.ErrorList');
  command('Build.BuildSolution');
  let listed = '';
  for (let i = 0; i < 40 && !/GONE1[^]*CS5001|CS5001[^]*GONE1/.test(listed); i++) listed = (await sleep(1000), rows());
  ok('the rows are there', ['taxRate', 'missingRate', 'GONE1', 'CS5001'].every((part) => listed.includes(part)), listed);
  ok('without a selection there are no commands', refused(`${menu}FixwithClaude`) && refused(`${menu}AddtoClaudeCodeChat`));

  rows('taxRate');
  command(`${menu}AddtoClaudeCodeChat`);
  let text = await filled();
  ok('one row is added with its link', /^error CS0103: .*taxRate.* \[@Order\.cs:3\] $/.test(text), text);
  ok('and not sent', await run(`!document.querySelector('.bubble')`));
  await empty();

  rows('taxRate|missingRate|GONE1|CS5001');
  command(`${menu}AddtoClaudeCodeChat`);
  text = await filled();
  const lines = text.trimEnd().split('\n').sort();
  ok('rows of two files, without a file and with a deleted file', lines.length === 4 && lines.some((l) => l.endsWith('[@Order.cs:3]')) && lines.some((l) => l.endsWith('[@Tax.cs:3]')) && lines.some((l) => /^error CS5001: [^[(]*(?:\([^)]*\))?[^[]*$/.test(l) && !l.includes('missing')) && lines.some((l) => l === 'warning GONE1: This file was deleted (Gone.cs is missing)'), lines);
  await empty();

  await run(`__live.length=0`);
  rows('missingRate');
  command(`${menu}FixwithClaude`);
  ok('Fix sends at once', await until(`/^Fix this error: error CS0103: .*missingRate.* \\[@Tax\\.cs:3\\]$/.test(document.querySelector('.bubble')?.innerText.trim()??'')`, 10), await run(`document.getElementById('content').innerText`));
  const before = readFileSync(join(place, 'Tax.cs'), 'utf8');
  const until2 = Date.now() + 60_000;
  let fixed = false;
  while (!fixed && Date.now() < until2) {
    await sleep(500);
    fixed = readFileSync(join(place, 'Tax.cs'), 'utf8') !== before;
    if (!fixed && (await run(`__live.some((m)=>m.kind==='cli'&&m.event.type==='result')`))) break;
  }
  ok('Claude works on that file', fixed, await run(`document.getElementById('content').innerText`));
  if (!(await run(`__live.some((m)=>m.kind==='cli'&&m.event.type==='result')`))) await run(`document.getElementById('send').click()`);
  await answer(20);
} finally {
  if (sessions.length) await forget(chat, sessions);
  chat?.close();
  console.log(script('close'));
  rmSync(solution, { force: true });
  rmSync(place, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
