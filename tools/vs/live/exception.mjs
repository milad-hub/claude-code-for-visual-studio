import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { script, sleep } from '../chat.mjs';
import { check } from '../setup.mjs';

const program = `using System;

public static class Program
{
    public static void Main() => Console.WriteLine(Parse("secret-7741"));

    private static int Parse(string text)
    {
        return int.Parse(text);
    }
}
`;
const debug = (...args) => execFileSync('pwsh', ['-NoProfile', '-File', fileURLToPath(new URL('../debug.ps1', import.meta.url)), ...args], { encoding: 'utf8' }).trim();
const project = '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>WinExe</OutputType><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n';

await check('exception check', { 'Shop.csproj': project, 'Program.cs': program }, async ({ chat, session, ok }) => {
  await session.post({ kind: 'setMode', value: 'plan' });
  let mode = debug('-Start');
  for (let i = 0; i < 40 && mode !== 'stopped'; i++) {
    await sleep(1000);
    mode = debug('-Mode');
  }
  ok('the sample stops at its exception', mode === 'stopped', mode);
  let link = { shown: false };
  for (let i = 0; i < 10 && !link.shown; i++) {
    await sleep(1000);
    link = JSON.parse(script('exception'));
  }
  ok('the exception window has the link', link.shown, script('exception', '-List'));
  ok('it is the first one', link.first, script('exception', '-List'));
  ok('the link can be reached with the keyboard', link.keyboard, link);
  if (link.shown) {
    script('exception', '-Click');
    await chat.until(`document.querySelector('.bubble')`, 20);
    const text = await chat.run(`document.querySelector('.bubble')?.innerText??''`);
    console.log(text);
    ok('the question names the type and the line', /^Why did my program stop with System\.FormatException at \[@Program\.cs:9\]\?/.test(text.trim()), text);
    ok('it has the calls', /Program\.Parse\(string\) in Program\.cs:9/.test(text) && /Program\.Main\(\) in Program\.cs:5/.test(text), text);
    ok('no message and no values are in it', !/secret-7741|not in a correct format/.test(text), text);
    const answer = await session.answer();
    ok('Claude explains it', /pars|number|format/i.test(answer.text), answer.text);
  }
  console.log(debug('-Stop'));
});
