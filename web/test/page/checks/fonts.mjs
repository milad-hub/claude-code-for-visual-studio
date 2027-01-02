import { ok, start } from '../check.mjs';

const p = await start(620, 700, false);
const { js, until } = p;
await until(`!document.getElementById('input').disabled`);
await js(`document.body.append(Object.assign(document.createElement('pre'),{id:'sample',style:'font-family:var(--mono)'}));0`);
const fonts = () => js(`[document.body,document.getElementById('sample')].map((el)=>getComputedStyle(el).fontFamily).join(' | ')`);
const theme = (more) =>
  js(`demoHost.emit(${JSON.stringify({ kind: 'theme', background: '#1f1f1f', text: '#fafafa', link: '#65adff', highlight: '#7160e8', button: '#403582', dark: true, ...more })})`);

const own = `"Segoe UI", "Segoe UI", system-ui, sans-serif | "Cascadia Mono", "Cascadia Mono", Consolas, monospace`;
ok('usual fonts', (await fonts()) === own, await fonts());
await theme({ codeFont: 'Courier New', textFont: 'Verdana' });
ok('fonts of the host come first', (await fonts()) === `Verdana, "Segoe UI", system-ui, sans-serif | "Courier New", "Cascadia Mono", Consolas, monospace`, await fonts());
await p.say('hello');
await js(`demoHost.cli(${JSON.stringify({ type: 'assistant', message: { id: 'f1', content: [{ type: 'text', text: '```csharp\nvar total = 1;\n```' }] } })})`);
await until(`document.querySelector('.answer pre code')`);
ok('code in a reply has the code font', (await js(`getComputedStyle(document.querySelector('.answer pre code')).fontFamily`)).startsWith('"Courier New"'));
await p.shot('own');
await theme({ codeFont: 'a", red; } * { color: red', textFont: '' });
ok('a strange name stays a name', (await js(`getComputedStyle(document.body).color`)) === 'rgb(250, 250, 250)' && (await fonts()).includes('"Cascadia Mono", Consolas, monospace'), await fonts());
await theme({});
ok('back to the usual fonts', (await fonts()) === own, await fonts());
await p.finish();
