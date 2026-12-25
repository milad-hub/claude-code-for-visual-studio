import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { check } from '../setup.mjs';

const program = `using System;
using System.Collections.Generic;
using System.Diagnostics;

public sealed class Login { public string User { get; set; } = "sam"; public string password = "hunter2"; public string ApiToken { get; set; } = "tok-998877"; }

public class Loud { public int Plain = 5; public int Evil { get { Program.Touched++; return Program.Touched; } } public override string ToString() { Program.Touched++; return "called"; } }

[DebuggerDisplay("shown {Evil}")]
public class Fancy : Loud { }

public sealed class Order { public int Id { get; set; } = 42; public decimal Price = 19.99m; public Login Login { get; set; } = new Login(); public List<string> Lines { get; set; } = new List<string> { "tea", "milk" }; public Loud Loud = new Loud(); public Login Backup = new Login(); }

public static class Program
{
    public static int Touched;

    public static void Main() => Total(new Order(), 3);

    private static decimal Total(Order order, int count)
    {
        var secretKey = "sk-112233";
        var fancy = new Fancy();
        var names = new Dictionary<string, int> { ["one"] = 1 };
        int? none = null;
        if (count == 3) throw new InvalidOperationException("Order 42 of sam has no tax");
        return order.Price * count + names.Count + fancy.Plain + (none ?? 0) + secretKey.Length;
    }
}
`;
const debug = (...args) => execFileSync('pwsh', ['-NoProfile', '-File', fileURLToPath(new URL('../debug.ps1', import.meta.url)), ...args], { encoding: 'utf8' }).trim();
const project = '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>WinExe</OutputType><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n';

await check('debugger check', { 'Shop.csproj': project, 'Program.cs': program }, async ({ chat, session, ok }) => {
  const { run } = chat;
  const tools = () => run(`__live.findLast((m)=>m.kind==='cli'&&m.event.subtype==='init')?.event.tools.filter((t)=>t.includes('debug')).join()??'no init'`);
  await session.ask('Answer with ok and use no tools.');
  ok('without the switch Claude has no debugger tools', (await tools()) === '', await tools());
  await session.post({ kind: 'setReadDebugger', on: true });
  const off = await session.ask('Call the visual-studio tool get_debug_state once and repeat its answer.');
  ok('with the switch it has them at once', (await tools()).includes('get_debug_state'), await tools());
  ok('nothing is debugged yet', off.list.includes('is not debugging'), off.list);
  let mode = debug('-Start');
  for (let i = 0; i < 40 && mode !== 'stopped'; i++) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    mode = debug('-Mode');
  }
  ok('the sample stops at its exception', mode === 'stopped', mode);
  const stopped = await session.ask('The program crashed in the debugger. Call get_debug_state of visual-studio once and say in which line of which file.');
  console.log(stopped.list);
  ok('the call stack has the right line', /Program\.Total.*Program\.cs\(26\)/.test(stopped.list), stopped.list);
  ok('the type of the exception is named', stopped.list.includes('System.InvalidOperationException'), stopped.list);
  ok('no values are in it', !/has no tax|hunter2|sk-112233/.test(stopped.list), stopped.list);
  ok('Claude names the line', /26/.test(stopped.text), stopped.text);
  const card = () => run(`document.querySelector('.card')?.innerText??''`);
  const press = (label) => run(`[...document.querySelectorAll('.card .choice')].find((c)=>c.innerText.includes(${JSON.stringify(label)}))?.click()`);
  const asks = () => chat.until(`document.querySelector('.card')`, 40);
  await session.send('Call get_debug_values of visual-studio once for frame 0, then name the exception message.');
  await asks();
  ok('the card names the frame', /variables of Program\.Total\(Order, int\)/.test(await card()) && /Program\.cs\(26\)/.test(await card()), await card());
  ok('there is no "always"', (await run(`document.querySelectorAll('.card .choice').length`)) === 2);
  await new Promise((resolve) => setTimeout(resolve, 500));
  await press('Yes, this time');
  const values = await session.answer();
  console.log(values.list);
  ok('arguments, locals and the message are read', ['count: int = 3', 'Price: decimal = 19.99M', 'Order 42 of sam has no tax', 'Not read: '].every((part) => values.list.includes(part)), values.list);
  ok('secrets are not', !/hunter2|sk-112233|tok-998877/.test(values.list) && /secretKey: string = \(hidden/.test(values.list) && /password: string = \(hidden/.test(values.list), values.list);
  ok('no code of the program was run', debug('-Read', 'Program.Touched') === '0', debug('-Read', 'Program.Touched'));
  await session.send('Call get_debug_values of visual-studio again for frame 1.');
  await asks();
  ok('it asks again', /Program\.Main\(\)/.test(await card()), await card());
  await new Promise((resolve) => setTimeout(resolve, 500));
  await press('No');
  const refused = await session.answer();
  ok('a no is a no', refused.list.includes('The user said no') && !/Values of/.test(refused.list), refused.list);
  console.log(debug('-Stop'));
});
