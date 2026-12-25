import { ok, start } from '../check.mjs';
const p = await start(620, 700, false); const { js, until, last } = p;
const crash = (more) => js(`demoHost.emit(${JSON.stringify({ kind: 'crash', exception: 'System.FormatException', file: { name: 'Tax.cs', path: 'C:\\Work\\Shop\\Tax.cs', from: 26, to: 26 }, stack: ['Shop.Parse(List<string>)', 'Shop.Total() in Tax.cs:26'], more: false, ...more })})`);
await until(`!document.getElementById('input').disabled`);
await js(`(()=>{const i=document.getElementById('input');i.value='half a thought';i.dispatchEvent(new Event('input'))})()`);

await crash(); await until(`demoHost.log.some((x)=>x.kind==='send')`); const sent = await last('send');
ok('the question names type, line and calls', sent.text.startsWith('Why did my program stop with System.FormatException at [@Tax.cs:26]?\n\nCall stack, newest first:\nShop.Parse(List<string>)\nShop.Total() in Tax.cs:26'), sent.text);
ok('Claude gets the lines of the file', sent.text.includes('@"C:\\Work\\Shop\\Tax.cs#L26"'), sent.text);
ok('the text in the box stays', await js(`document.getElementById('input').value==='half a thought'`));
ok('the bubble shows the types as text', await js(`document.querySelector('.bubble-text').innerText.includes('List<string>')`)); await p.shot('question');
await crash({ exception: '', file: null, stack: [] });
ok('it works without details, and waits for the reply', await until(`/Why did my program stop with an exception\\?/.test(document.getElementById('queue').innerText)`), await js(`document.getElementById('queue').innerText`));
await p.finish();
