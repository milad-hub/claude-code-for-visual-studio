import { ok, sleep, start } from '../check.mjs';
const file = (from, to, path = 'C:\\Work\\Shop\\src\\Order.cs') => ({ name: 'Order.cs', path, ...(from ? { from, to } : {}) });
const code = (action, ...files) => js(`demoHost.emit(${JSON.stringify({ kind: 'code', action, files })})`);
const sends = () => js(`demoHost.log.filter(x=>x.kind==='send').length`);

const p = await start(620, 700, false); const { js, until, last } = p; const value = () => js(`document.getElementById('input').value`);
await until(`!document.getElementById('input').disabled`);
await p.click('#input'); await p.type('Look at '); await code('add', file(12, 18)); await sleep(150);
ok('selected lines become a link', (await value()) === 'Look at [@Order.cs:12-18] ', await value()); ok('and nothing is sent', (await sends()) === 0);
await code('add', file(40, 40)); await code('add', file()); await code('add', file(12, 18, 'C:\\Work\\Old\\Order.cs')); await code('add', file(12, 18)); await sleep(150);
ok('one line, a whole file and the same name elsewhere', (await value()) === 'Look at [@Order.cs:12-18] [@Order.cs:40] [@Order.cs] [@Order (2).cs:12-18] [@Order.cs:12-18] ', await value());
await p.shot('links');
const seen = () => js(`document.body.innerText`);
await js(`demoHost.emit(${JSON.stringify({ kind: 'code', action: 'add', files: [file()], more: 2 })})`); await sleep(150);
ok('items over the limit are named', (await seen()).includes('2 more selected items were left out.'));
await js(`demoHost.emit(${JSON.stringify({ kind: 'code', action: 'add', files: [file()], more: 1 })})`); await sleep(150);
ok('also a single one', (await seen()).includes('1 more selected item was left out.'));
const draft = await value(); await code('explain', file(3, 5)); await until(`demoHost.log.some(x=>x.kind==='send')`);
const sent = await last('send'); ok('Explain sends at once', sent.text === 'Explain this code: [@Order.cs:3-5]\n\n<attached_files>\n[@Order.cs:3-5]: @"C:\\Work\\Shop\\src\\Order.cs#L3-5"\n</attached_files>', sent.text); ok('the text in the box stays', (await value()) === draft, await value());
await code('fix', file(7, 7)); await sleep(200);
ok('Fix during a reply waits in the queue', /Find and fix the problem in this code: \[@Order\.cs:7\]/.test(await js(`document.getElementById('queue').innerText`)), await js(`document.getElementById('queue').innerText`)); ok('and the text still stays', (await value()) === draft);
await js(`[...document.querySelectorAll('.bubble a.file-link')].find(e=>/3-5/.test(e.innerText)).click()`); await sleep(100);
const opened = await last('openFile'); ok('a click opens the lines', opened?.path === 'C:\\Work\\Shop\\src\\Order.cs' && opened.line === 3 && opened.to === 5, JSON.stringify(opened)); await p.shot('sent');

await js(`location.hash='#trust';location.reload()`); await sleep(500); ok('the folder is not trusted now', await until(`!!document.querySelector('.setup button')&&document.getElementById('input').disabled`));
await code('explain', file(3, 5)); await sleep(300); ok('a folder that is not trusted gets nothing', (await sends()) === 0);
await js(`[...document.querySelectorAll('.setup button')].find(e=>/trust/i.test(e.innerText)).click()`);
ok('the question waits for the trust', await until(`demoHost.log.some(x=>x.kind==='send'&&/Order\\.cs:3-5/.test(x.text))`));

await p.finish();
