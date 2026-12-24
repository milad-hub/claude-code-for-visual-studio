import { open, sleep } from './browser.mjs';
const p = await open(420, 800); await sleep(500); const r = []; const ok = (n, v, x = '') => { r.push(v); console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
const reply = (minutes) => p.run(`(()=>{const e={type:'assistant',message:{content:[{type:'text',text:'Done.'}],usage:{cache_creation:{ephemeral_${minutes === 60 ? '1h' : '5m'}_input_tokens:10}}}};for(let run=0;run<6;run++)demoHost.emit({kind:'cli',run,event:{...e,uuid:'c${minutes}'+run}})})()`);
const size = (width) => p.send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
const seen = () => p.run(`(()=>{const e=document.getElementById('clock'),b=e.getBoundingClientRect();return b.width?[b.x+b.width/2,b.y+b.height/2]:null})()`);
ok('hidden before any reply', !await seen()); await reply(60); await sleep(1200);
await p.move(200, 200); await p.move(...await seen()); await sleep(800); const tip = await p.run(`document.querySelector('.tip')?.innerText ?? ''`);
ok('tooltip has both lines', /expires in about 60 min\.\s+After that, your next message can be slower and cost more\./.test(tip), tip); await p.shot('s14-hour'); await p.move(200, 200);
for (const tasks of [false, true]) for (const width of [320, 351, 380, 421, 470, 561]) {
  await size(width);
  await p.run(`(()=>{const t=document.getElementById('tasks');t.hidden=${!tasks};t.textContent='2 running';document.getElementById('context').hidden=false;const m=document.getElementById('mode');m.dataset.was??=m.innerHTML;m.innerHTML=m.dataset.was.replace(/Auto|Edit automatically/,'Edit automatically')})()`); await sleep(100);
  const over = await p.run(`(()=>{const b=document.querySelector('.bar'),s=document.getElementById('send').getBoundingClientRect();return Math.round(s.right-b.getBoundingClientRect().right)+' '+(b.scrollWidth-b.clientWidth)+' clock:'+!!document.getElementById('clock').offsetWidth+' mic:'+!!document.getElementById('dictate').offsetWidth})()`);
  ok(`fits ${width}${tasks ? ' with tasks' : ''}`, Number(over.split(' ')[0]) <= 0 && over.split(' ')[1] === '0' && await p.run(`document.getElementById('send').offsetWidth`) === 26, over); console.log('    ', over);
}
await size(351); await sleep(100); await p.shot('s14-narrow'); await size(420); await reply(5); await sleep(1200); ok('five minutes', /5 min/.test(await p.run(`document.getElementById('clock').dataset.tip`))); ok('no page errors', await p.run('__errors.length===0'));
console.log(r.every(Boolean) ? 'ALL OK' : 'SOME FAILED'); p.stop(); process.exit();
