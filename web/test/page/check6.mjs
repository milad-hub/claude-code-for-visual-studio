import { open, sleep } from './browser.mjs';
const p = await open(420, 800); await sleep(500);
const msg = (model, uuid) => `demoHost.emit({kind:'cli',run:1,event:{type:'assistant',uuid:'${uuid}',message:{model:'${model}',content:[{type:'text',text:'first line\\nsecond line\\n\\n- item'}]}}})`;
await p.run(msg('<synthetic>', 'a')); await p.run(msg('claude-opus-5-5', 'b')); await sleep(400);
const n = await p.run(`[...document.querySelectorAll('.answer')].map(e=>e.querySelectorAll('br').length+'/'+e.querySelectorAll('li').length).join(' ')`);
console.log(n, await p.run('__errors.length'), n === '1/1 1/1' ? 'ALL OK' : 'FAILED'); p.stop(); process.exit();
