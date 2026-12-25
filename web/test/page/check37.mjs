import { open, sleep } from './browser.mjs';
const r = []; const ok = (n, v, x = '') => { r.push(!!v); console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
const until = async (js, test, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await js(test)) return true; await sleep(100); } return false; };
const file = (from, to, path = 'C:\\Work\\Shop\\src\\Order.cs') => ({ name: 'Order.cs', path, ...(from ? { from, to } : {}) });
const code = (js, action, ...files) => js(`demoHost.emit(${JSON.stringify({ kind: 'code', action, files })})`);
const last = (js, kind) => js(`JSON.stringify(demoHost.log.filter(x=>x.kind===${JSON.stringify(kind)}).at(-1)??null)`).then(JSON.parse);
const sends = (js) => js(`demoHost.log.filter(x=>x.kind==='send').length`);
let errors = 0;

const p = await open(620, 700, false); const js = (s) => p.run(s); const value = () => js(`document.getElementById('input').value`);
await until(js, `!document.getElementById('input').disabled`);
await p.click('#input'); await p.type('Look at '); await code(js, 'add', file(12, 18)); await sleep(150);
ok('selected lines become a link', (await value()) === 'Look at [@Order.cs:12-18] ', await value()); ok('and nothing is sent', (await sends(js)) === 0);
await code(js, 'add', file(40, 40)); await code(js, 'add', file()); await code(js, 'add', file(12, 18, 'C:\\Work\\Old\\Order.cs')); await code(js, 'add', file(12, 18)); await sleep(150);
ok('one line, a whole file and the same name elsewhere', (await value()) === 'Look at [@Order.cs:12-18] [@Order.cs:40] [@Order.cs] [@Order (2).cs:12-18] [@Order.cs:12-18] ', await value());
await p.shot('s37-links');
const draft = await value(); await code(js, 'explain', file(3, 5)); await until(js, `demoHost.log.some(x=>x.kind==='send')`);
const sent = await last(js, 'send'); ok('Explain sends at once', sent.text === 'Explain this code: [@Order.cs:3-5]\n\n<attached_files>\n[@Order.cs:3-5]: @"C:\\Work\\Shop\\src\\Order.cs#L3-5"\n</attached_files>', sent.text); ok('the text in the box stays', (await value()) === draft, await value());
await code(js, 'fix', file(7, 7)); await sleep(200);
ok('Fix during a reply waits in the queue', /Find and fix the problem in this code: \[@Order\.cs:7\]/.test(await js(`document.getElementById('queue').innerText`)), await js(`document.getElementById('queue').innerText`)); ok('and the text still stays', (await value()) === draft);
await js(`[...document.querySelectorAll('.bubble a.file-link')].find(e=>/3-5/.test(e.innerText)).click()`); await sleep(100);
const opened = await last(js, 'openFile'); ok('a click opens the lines', opened?.path === 'C:\\Work\\Shop\\src\\Order.cs' && opened.line === 3 && opened.to === 5, JSON.stringify(opened)); await p.shot('s37-sent');
errors += await js('__errors.length');

await js(`location.hash='#trust';location.reload()`); await sleep(500); ok('the folder is not trusted now', await until(js, `!!document.querySelector('.setup button')&&document.getElementById('input').disabled`));
await code(js, 'explain', file(3, 5)); await sleep(300); ok('a folder that is not trusted gets nothing', (await sends(js)) === 0);
await js(`[...document.querySelectorAll('.setup button')].find(e=>/trust/i.test(e.innerText)).click()`);
ok('the question waits for the trust', await until(js, `demoHost.log.some(x=>x.kind==='send'&&/Order\\.cs:3-5/.test(x.text))`)); errors += await js('__errors.length');

console.log(`${r.filter(Boolean).length}/${r.length} errors ${errors}`); process.exit(r.every(Boolean) && !errors ? 0 : 1);
