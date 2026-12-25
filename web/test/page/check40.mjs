import { open, sleep } from './browser.mjs';
const r = []; const ok = (n, v, x = '') => { r.push(!!v); console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
const p = await open(620, 500, false); const js = (s) => p.run(s);
const until = async (test, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await js(test)) return true; await sleep(100); } return false; };
const active = (file) => js(`demoHost.emit(${JSON.stringify({ kind: 'active', file })})`);
const label = () => js(`(()=>{const b=document.getElementById('active');return b.hidden?null:{text:b.innerText.trim(),on:b.getAttribute('aria-pressed')==='true',tip:b.dataset.tip,name:b.ariaLabel,width:Math.round(b.getBoundingClientRect().width)}})()`);
const sent = () => js(`JSON.stringify(demoHost.log.filter(x=>x.kind==='send'))`).then(JSON.parse);
const say = async (text) => { const count = (await sent()).length; await js(`(()=>{const i=document.getElementById('input');i.value=${JSON.stringify(text)};i.dispatchEvent(new Event('input'));document.getElementById('send').click()})()`); await until(`demoHost.log.filter(x=>x.kind==='send').length>${count}`); return (await sent()).at(-1); };
const order = { name: 'Order.cs', path: 'C:\\Work\\Shop\\Order.cs' };
await until(`!document.getElementById('input').disabled`);

ok('no open file, no label', (await label()) === null);
await active(order); let now = await label();
ok('the open file is named and shared from the start', now?.text === 'Order.cs' && now.on && /sees Order\.cs/.test(now.tip) && now.name === 'Share Order.cs with Claude', JSON.stringify(now)); await p.shot('s40-file');
await active({ ...order, from: 3, to: 9 }); now = await label();
ok('a selection shows its number of lines', now?.text === '7 lines selected' && /Order\.cs:3-9/.test(now.tip), JSON.stringify(now)); await p.shot('s40-lines');
await active({ ...order, from: 3, to: 3 }); ok('also one line', (await label())?.text === '1 line selected', JSON.stringify(await label()));
await js(`document.getElementById('active').click()`); now = await label();
ok('a click stops sharing', now && !now.on && /does not see/.test(now.tip), JSON.stringify(now)); ok('and is remembered', await js(`JSON.parse(localStorage.getItem('preferences')).share===false`)); await p.shot('s40-off');
ok('then nothing goes along', !('share' in (await say('refuse one'))));
await js(`document.getElementById('active').click()`);
ok('a second click shares again', (await label())?.on && (await say('refuse two')).share === true);
ok('commands go alone', !('share' in (await say('/refuse'))));
await active({ ...order, name: 'AVeryLongNameOfAFileThatNeedsMuchMoreRoomThanThereIs.cs' });
for (const width of [620, 420, 330]) {
  await p.send('Emulation.setDeviceMetricsOverride', { width, height: 500, deviceScaleFactor: 1, mobile: false }); await sleep(200); await p.shot(`s40-${width}`);
  ok(`the bar fits at ${width}`, await js(`(()=>{const b=document.querySelector('.bar'),s=document.getElementById('send').getBoundingClientRect(),c=document.getElementById('composer').getBoundingClientRect(),a=document.getElementById('active').getBoundingClientRect();return b.scrollWidth<=b.clientWidth&&s.right<=c.right&&a.width>=24})()`), await js(`JSON.stringify([...document.querySelectorAll('.bar > *')].map(e=>[e.id,e.getBoundingClientRect().width]))`));
}
await active(null); ok('the label goes with the file', (await label()) === null);
console.log(`${r.filter(Boolean).length}/${r.length} errors ${await js('__errors.length')} ${await js('__errors.join()')}`); process.exit(r.every(Boolean) && !(await js('__errors.length')) ? 0 : 1);
