import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { connect, forget, openChat, script, sleep, talk } from '../chat.mjs';

const vsix = process.argv[2];
const root = fileURLToPath(new URL('../../../', import.meta.url));
const place = join(root, 'tmp', 'build-check');
const solution = join(root, 'live-check.slnx');
if (existsSync(solution)) throw new Error(`${solution} is already there.`);

let failed = 0;
const ok = (name, value, detail = '') => {
  if (!value) failed++;
  console.log(value ? 'ok  ' : 'FAIL', name, value ? '' : JSON.stringify(detail).slice(0, 900));
};
const write = (name, text) => {
  mkdirSync(join(place, name, '..'), { recursive: true });
  writeFileSync(join(place, name), text);
};
const total = (rate) => write('Shop/Order.cs', `namespace Shop;\n\npublic static class Order\n{\n    public static int Total(int price) => price * ${rate};\n}\n`);
const building = () => script('command', '-Building') === 'True';

rmSync(place, { recursive: true, force: true });
total('taxRate');
write('Shop/Shop.csproj', '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n');
write('Old/Old.cs', 'public static class Old { public static int One() { return 1; } }\n');
write('Old/Old.csproj', '<?xml version="1.0" encoding="utf-8"?>\n<Project ToolsVersion="15.0" DefaultTargets="Build" xmlns="http://schemas.microsoft.com/developer/msbuild/2003">\n  <PropertyGroup>\n    <Configuration Condition="\'$(Configuration)\' == \'\'">Debug</Configuration>\n    <Platform Condition="\'$(Platform)\' == \'\'">AnyCPU</Platform>\n    <ProjectGuid>{0B7C6F0E-52F4-4B0D-9B63-0D6E3F6B7A11}</ProjectGuid>\n    <OutputType>Library</OutputType>\n    <AssemblyName>Old</AssemblyName>\n    <TargetFrameworkVersion>v4.7.2</TargetFrameworkVersion>\n    <OutputPath>bin\\$(Configuration)\\</OutputPath>\n  </PropertyGroup>\n  <ItemGroup><Compile Include="Old.cs" /></ItemGroup>\n  <Import Project="$(MSBuildToolsPath)\\Microsoft.CSharp.targets" />\n</Project>\n');
write('Slow/Slow.csproj', '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup><Target Name="Wait" BeforeTargets="BeforeBuild" Condition="Exists(\'wait.txt\')"><Exec Command="ping -n 26 127.0.0.1 &gt; nul" /></Target></Project>\n');
write('Slow/wait.txt', '');
write('Slow/Slow.cs', 'public static class Slow { }\n');
writeFileSync(solution, `<Solution>\n${['Shop', 'Old', 'Slow'].map((name) => `  <Project Path="tmp/build-check/${name}/${name}.csproj" />`).join('\n')}\n</Solution>\n`);

let chat;
let sessions = [];
try {
  console.log(execFileSync('pwsh', ['-NoProfile', '-File', fileURLToPath(new URL('../start.ps1', import.meta.url)), '-Target', solution, ...(vsix ? ['-Vsix', vsix] : [])], { encoding: 'utf8' }).trim());
  await openChat();
  chat = await connect();
  const { run, until } = chat;
  ok('the chat is ready', await until(`!document.getElementById('input').disabled`, 40));
  const { answer, ask, made, post, send } = await talk(chat);
  sessions = made;
  await post({ kind: 'setMode', value: 'default' });
  const card = async () => (await until(`!!document.querySelector('.card')`, 40)) && run(`document.querySelector('.card-title').innerText.replace(/\\s+/g,' ').trim()`);
  const yes = () => run(`[...document.querySelectorAll('.card button')].find((button)=>/^\\s*\\d?\\s*Yes\\s*\\d?\\s*$/.test(button.innerText)).click()`);
  const build = async (text, seconds) => {
    await send(text);
    const title = await card();
    if (title) await yes();
    return { title, ...(await answer(seconds)) };
  };
  await sleep(4000);

  let turn = await build('Build only the project Shop in Visual Studio, once. Do not fix anything. Name file, line and code of each error.');
  ok('the question names the project', turn.title === 'Build Shop in Visual Studio?', turn);
  ok('a failed build names the error', /The build failed after \d+ s: 0 of 1 projects/.test(turn.list) && /Order\.cs\(5,\d+\): error CS0103/.test(turn.list) && /CS0103/.test(turn.text), turn);
  total('2');
  turn = await build('I fixed it. Rebuild the project Shop, once, with rebuild set to true.');
  ok('a fixed project is built again from the start', turn.title === 'Rebuild Shop in Visual Studio?' && /The build succeeded after \d+ s: 1 of 1 projects/.test(turn.list), turn);
  turn = await build('Now build the project Old, once.');
  ok('an old .NET Framework project builds', /The build succeeded after \d+ s: 1 of 1 projects/.test(turn.list), turn);
  turn = await build('Now build a project called Nothing, once. Do not try another name.');
  ok('an unknown project lists the real ones', /no project called Nothing\. Projects: .*Shop\.csproj/.test(turn.list), turn);

  await send('Now build the whole solution, once.');
  const title = await card();
  ok('the question names the solution', title === 'Build live-check in Visual Studio?', title);
  await yes();
  let running = false;
  for (let i = 0; i < 20 && !running; i++) running = (await sleep(300), building());
  const started = running;
  ok('the solution builds', started);
  await sleep(1500);
  await run(`document.getElementById('send').click()`);
  const stopped = await answer(15);
  for (let i = 0; i < 20 && running; i++) running = (await sleep(300), building());
  ok('Stop in the chat stops the build', started && stopped.done && !running, { stopped, started, running });

  script('command', '-Command', 'Build.BuildSolution');
  await sleep(1500);
  turn = await build('Try to build the solution once more, once. If that is refused, tell me why and stop.');
  ok('a build started by hand is left alone', /A build is already running/.test(turn.list) && building(), turn);
  script('command', '-Command', 'Build.Cancel');
  for (let i = 0; i < 20 && building(); i++) await sleep(300);
  rmSync(join(place, 'Slow', 'wait.txt'));
  turn = await build('Now build the whole solution, once.');
  ok('the whole solution builds to the end', /The build succeeded after \d+ s: 3 of 3 projects/.test(turn.list), turn);

  script('command', '-Command', 'File.OpenFolder', '-Arguments', root.replace(/[\\/]$/, ''));
  await sleep(6000);
  turn = await build('Now build in Visual Studio, once. If that is refused, tell me why and stop. Run no command.');
  ok('a folder without a solution is refused', turn.title === 'Build the solution in Visual Studio?' && /No solution is open/.test(turn.list), turn);
} finally {
  if (sessions.length) {
    await chat.run(`document.querySelector('.card')&&document.getElementById('send').click()`);
    await forget(chat, sessions);
  }
  chat?.close();
  console.log(script('close'));
  rmSync(solution, { force: true });
}
process.exit(failed ? 1 : 0);
