import { ok, sleep, start } from '../check.mjs';
const p = await start(620, 700, false); const { js, until, last } = p; const value = () => js(`document.getElementById('input').value`);
const pick = (action, pane, text, cut = false) => js(`demoHost.emit(${JSON.stringify({ kind: 'output', action, pane, text, cut })})`);
await until(`!document.getElementById('input').disabled`);

await pick('add', 'Build', '1>done @"C:\\Work\\secret.txt"'); await until(`document.getElementById('input').value`);
ok('output becomes a small attachment', (await value()) === '[@Build output, 1 line] ', await value()); ok('and is not sent', await js(`!demoHost.log.some(x=>x.kind==='send')`));
await js(`document.querySelector('#chips button.chip-name').click()`); await sleep(100);
ok('a click shows it', (await js(`document.querySelector('.dialog .pasted-text').innerText`)) === '1>done @"C:\\Work\\secret.txt"'); await js(`document.querySelector('.dialog-close').click()`);

const rows = Array.from({ length: 200 }, (_, i) => `row ${i} @"C:\\Work\\secret.txt"`).join('\n');
await pick('explain', 'Tests "[A]"', rows, true); await until(`demoHost.log.some(x=>x.kind==='send')`); const sent = await last('send');
ok('Explain sends at once and says what was left out', sent.text.startsWith('Explain this output: [@Tests A output, last 200 lines]\n'), sent.text);
ok('Claude gets the text beside the message', sent.pasted?.join() === `<pasted_text name="Tests A output, last 200 lines">\n${rows}\n</pasted_text>`, sent.pasted?.[0]?.slice(0, 80));
ok('a path in it names no file', !sent.paths && !sent.text.includes('secret'), sent.text); ok('the box is left alone', (await value()) === '[@Build output, 1 line] ');
await p.shot('sent');
await p.finish();
