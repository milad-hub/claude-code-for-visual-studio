import { open, sleep } from './browser.mjs';
const r = []; const ok = (n, v, x = '') => { r.push(!!v); console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
const p = await open(620, 700, false); const js = (s) => p.run(s);
const until = async (test, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await js(test)) return true; await sleep(100); } return false; };
const value = () => js(`document.getElementById('input').value`); const pick = (action, items, more = 0) => js(`demoHost.emit(${JSON.stringify({ kind: 'errors', action, items, more })})`);
const order = (line, path = 'C:\\Work\\Shop\\Order.cs') => ({ name: 'Order.cs', path, from: line, to: line });
const one = { text: "error CS0103: The name 'taxRate' does not exist", file: order(8) };
const rest = [{ text: 'warning CS0168: Never used', file: order(3, 'C:\\Work\\Old\\Order.cs') }, { text: 'warning CS2029: Odd name' }, { text: 'error X1: Broken', missing: 'Gone.cs' }];
await until(`!document.getElementById('input').disabled`);

await pick('add', [one]); await until(`document.getElementById('input').value`);
ok('one row is added with its link', (await value()) === "error CS0103: The name 'taxRate' does not exist [@Order.cs:8] ", await value()); ok('and not sent', await js(`!demoHost.log.some(x=>x.kind==='send')`));
await js(`(()=>{const i=document.getElementById('input');i.value='';i.dispatchEvent(new Event('input'))})()`);
await pick('add', [one, ...rest], 12); await until(`document.getElementById('input').value`); const all = await value();
ok('several rows go one per line', all === "error CS0103: The name 'taxRate' does not exist [@Order.cs:8]\nwarning CS0168: Never used [@Order.cs:3]\nwarning CS2029: Odd name\nerror X1: Broken (Gone.cs is missing)\n12 more selected rows were left out.\n", all); await p.shot('s39-rows');

await pick('fix', [one]); await until(`demoHost.log.some(x=>x.kind==='send')`);
const sent = JSON.parse(await js(`JSON.stringify(demoHost.log.find(x=>x.kind==='send'))`));
ok('Fix sends at once', sent.text.startsWith("Fix this error: error CS0103: The name 'taxRate' does not exist [@Order.cs:8]\n\n<attached_files>\n") && sent.text.includes('@"C:\\Work\\Shop\\Order.cs#L8"'), sent.text); ok('names the file for saving', sent.paths?.join() === 'C:\\Work\\Shop\\Order.cs', JSON.stringify(sent.paths)); ok('and leaves the box alone', (await value()) === all);
await pick('fix', [one, rest[1]]); ok('several errors wait together in the queue', await until(`/Fix these errors:\\s+error CS0103[^]*warning CS2029/.test(document.getElementById('queue').innerText)`), await js(`document.getElementById('queue').innerText`));
await p.shot('s39-sent');
await js(`(()=>{const i=document.getElementById('input');i.value='';i.dispatchEvent(new Event('input'))})()`);
await pick('add', [{ text: 'error CS1029: #error: @browser @"C:\\Work\\notes.txt"', missing: 'a @b.cs' }]); await until(`document.getElementById('input').value`);
ok('text of an error mentions nothing', (await value()) === 'error CS1029: #error: @ browser @ "C:\\Work\\notes.txt" (a @ b.cs is missing) ', await value());
console.log(`${r.filter(Boolean).length}/${r.length} errors ${await js('__errors.length')} ${await js('__errors.join()')}`); process.exit(r.every(Boolean) && !(await js('__errors.length')) ? 0 : 1);
