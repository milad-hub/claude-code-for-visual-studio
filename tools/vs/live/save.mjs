import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { connect, forget, openChat, script, sleep, talk } from '../chat.mjs';

const vsix = process.argv[2];
const root = fileURLToPath(new URL('../../../', import.meta.url));
const place = join(root, 'tmp', 'save check');
const solution = join(root, 'live-check.slnx');
if (existsSync(solution)) throw new Error(`${solution} is already there.`);

let failed = 0;
const ok = (what, value, detail = '') => {
  if (!value) failed++;
  console.log(value ? 'ok  ' : 'FAIL', what, value ? '' : JSON.stringify(detail).slice(0, 900));
};
const file = (name) => join(place, name);
const type = (name, text) => script('code', '-File', file(name), '-Insert', `${text}\n`);
const disk = (name) => readFileSync(file(name), 'utf8');

rmSync(place, { recursive: true, force: true });
mkdirSync(place, { recursive: true });
for (const name of ['Order.cs', 'Tax.cs', 'Locked.cs', 'Other.cs']) writeFileSync(file(name), `public static class ${name.slice(0, -3)}\n{\n    public const int Rate = 2;\n}\n`);
writeFileSync(file('Shop.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n');
writeFileSync(solution, '<Solution><Project Path="tmp/save check/Shop.csproj" /></Solution>\n');

let chat;
let sessions = [];
try {
  console.log(execFileSync('pwsh', ['-NoProfile', '-File', fileURLToPath(new URL('../start.ps1', import.meta.url)), '-Target', solution, ...(vsix ? ['-Vsix', vsix] : [])], { encoding: 'utf8' }).trim());
  await openChat();
  chat = await connect();
  const { run, until } = chat;
  ok('the chat is ready', await until(`!document.getElementById('input').disabled`, 40));
  const { ask, made, post } = await talk(chat);
  sessions = made;
  await post({ kind: 'setMode', value: 'acceptEdits' });

  type('Other.cs', '// quince');
  type('Order.cs', '// walnut');
  let turn = await ask('Read "tmp/save check/Order.cs" with the Read tool, once. Answer with the word in its first line only.');
  ok('Claude reads text that was not saved', /walnut/i.test(turn.text) && disk('Order.cs').startsWith('// walnut'), turn);
  ok('the other unsaved file stays unsaved', !disk('Other.cs').includes('quince'));

  type('Order.cs', '// papaya');
  turn = await ask('Change Rate to 9 in "tmp/save check/Order.cs" with the Edit tool. Run no command. Then say done.');
  ok('an edit keeps text that was not saved', /papaya[^]*walnut[^]*Rate = 9/.test(disk('Order.cs')), [turn, disk('Order.cs')]);

  type('Tax.cs', '// turnip');
  turn = await ask('Use no tool. Answer with the word in the first line of @"tmp/save check/Tax.cs" only.');
  ok('a mentioned file is saved when the message is sent', /turnip/i.test(turn.text) && !turn.tool.length, turn);

  type('Tax.cs', '// radish');
  turn = await ask('Run `head -1 "tmp/save check/Tax.cs"` in the Bash tool, exactly like this and once. Answer with the word it prints only.');
  ok('a simple command reads it too', /radish/i.test(turn.text), turn);

  type('Locked.cs', '// celery');
  chmodSync(file('Locked.cs'), 0o444);
  turn = await ask('Read "tmp/save check/Locked.cs" with the Read tool, once. If it is refused, tell me the reason and stop.');
  ok('a read-only file is refused with the reason', /Locked\.cs has unsaved changes in Visual Studio and is read-only/.test(turn.list) && !disk('Locked.cs').includes('celery'), turn);
  const text = 'What is in @"tmp/save check/Locked.cs"?';
  const before = await run(`document.querySelectorAll('.bubble').length`);
  await chat.say(text);
  ok('a message that names it comes back into the box', await until(`document.getElementById('input').value===${JSON.stringify(text)}&&/read-only/.test(document.getElementById('notice').innerText)`, 10), await run(`document.getElementById('notice').innerText`));
  ok('and was not sent', (await run(`document.querySelectorAll('.bubble').length`)) === before);
  await run(`(()=>{const i=document.getElementById('input');i.value='';i.dispatchEvent(new Event('input'))})()`);
  chmodSync(file('Locked.cs'), 0o666);

  await post({ kind: 'setSaveAll', on: true });
  turn = await ask('Run `echo ready` in the Bash tool, exactly like this and once. Then say done.');
  ok('the setting saves all files before a command', disk('Other.cs').startsWith('// quince') && disk('Locked.cs').startsWith('// celery'), [turn, disk('Other.cs')]);
} finally {
  chmodSync(file('Locked.cs'), 0o666);
  if (sessions.length) {
    await chat.run(`document.querySelector('.card')&&document.getElementById('send').click()`);
    await forget(chat, sessions);
  }
  chat?.close();
  console.log(script('close'));
  rmSync(solution, { force: true });
  rmSync(place, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
