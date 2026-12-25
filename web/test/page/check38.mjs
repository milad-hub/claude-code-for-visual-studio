import { open, sleep } from './browser.mjs';
const r = []; const ok = (n, v, x = '') => { r.push(!!v); console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
const p = await open(620, 700, false); const js = (s) => p.run(s);
const until = async (test, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await js(test)) return true; await sleep(100); } return false; };
const value = () => js(`document.getElementById('input').value`); const sent = () => js(`JSON.stringify(demoHost.log.filter(x=>x.kind==='send'))`).then(JSON.parse);
const say = async (text) => { const count = (await sent()).length; await js(`(()=>{const i=document.getElementById('input');i.value=${JSON.stringify(text)};i.dispatchEvent(new Event('input'));document.getElementById('send').click()})()`); await until(`demoHost.log.filter(x=>x.kind==='send').length>${count}`); return (await sent()).at(-1); };
const refuse = (id) => js(`demoHost.emit({kind:'notSent',id:${JSON.stringify(id)},text:'Order.cs has unsaved changes in Visual Studio and is read-only. Save it, then send the message again.'})`);
await until(`!document.getElementById('input').disabled`);

const row = `[...document.querySelectorAll('.menu-row')].find(e=>/^Save all files before commands/.test(e.innerText))`;
await js(`document.getElementById('commands').click()`);
ok('the setting is in the menu', await until(`!!${row}`)); await js(`${row}?.scrollIntoView()`); await sleep(300); await p.shot('s38-setting'); await js(`${row}?.click()`);
ok('and is off until it is switched on', await until(`demoHost.log.filter(x=>x.kind==='setSaveAll').map(x=>x.on).join()==='true'&&!demoHost.log.find(x=>x.kind==='start').saveAll&&JSON.parse(localStorage.getItem('preferences')).saveAll===true`));
await js(`document.getElementById('commands').click()`); await until(`!document.querySelector('.menu')`);

const first = await say('Look at @src/Order.cs please'); ok('the message names its files', JSON.stringify(first.paths) === '["src/Order.cs"]', JSON.stringify(first));
await js(`(()=>{const i=document.getElementById('input');i.value='and more';i.dispatchEvent(new Event('input'))})()`);
await refuse(first.id); await sleep(200);
ok('an unsent message comes back into the box', (await value()) === 'Look at @src/Order.cs please\nand more', await value());
ok('and leaves the chat', await js(`!document.querySelector('.bubble')&&document.getElementById('working').hidden`)); ok('with the reason', /read-only/.test(await js(`document.getElementById('notice').innerText`)));
await p.shot('s38-back');

const again = await say('Again'); await js(`(()=>{const i=document.getElementById('input');i.value='';i.dispatchEvent(new Event('input'))})()`);
const waiting = await say('Then @src/Tax.cs'); ok('a second message waits', waiting.id !== again.id && /Then/.test(await js(`document.getElementById('queue').innerText`)));
await refuse(waiting.id); await sleep(200);
ok('it comes back from the queue too', (await value()) === 'Then @src/Tax.cs' && !(await js(`document.getElementById('queue').innerText`)), await value()); ok('while the reply goes on', await js(`document.querySelectorAll('.bubble').length===1`));
console.log(`${r.filter(Boolean).length}/${r.length} errors ${await js('__errors.length')} ${await js('__errors.join()')}`); process.exit(r.every(Boolean) && !(await js('__errors.length')) ? 0 : 1);
