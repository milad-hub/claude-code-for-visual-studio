import { ok, sleep, start } from '../check.mjs';
const p = await start(420, 800); await sleep(500);
const msg = (model, uuid) => `demoHost.emit({kind:'cli',run:1,event:{type:'assistant',uuid:'${uuid}',message:{model:'${model}',content:[{type:'text',text:'first line\\nsecond line\\n\\n- item'}]}}})`;
await p.run(msg('<synthetic>', 'a')); await p.run(msg('claude-opus-5-5', 'b')); await sleep(400);
const n = await p.run(`[...document.querySelectorAll('.answer')].map(e=>e.querySelectorAll('br').length+'/'+e.querySelectorAll('li').length).join(' ')`);
ok('single line breaks stay, lists too', n === '1/1 1/1', n);
await p.finish();
