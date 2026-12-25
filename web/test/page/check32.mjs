import { open, sleep } from './browser.mjs';
const r = []; const ok = (n, v, x = '') => { r.push(!!v); console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
const p = await open(700, 620, false); const js = (s) => p.run(s);
await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `{const Real=Date;window.Date=class extends Real{constructor(...a){a.length?super(...a):super('2026-06-10T12:00:00')}};}` });
await p.send('Page.reload'); await sleep(700);
await js(`(()=>{window.__t=[];const f=document.querySelector('#perch .mascot'),s=document.querySelector('.mascot-say'),a=document.querySelector('.mascot-arm.right'),k=document.querySelector('#perch');const x0=f.getBoundingClientRect().x;setInterval(()=>__t.push([Math.round(performance.now()),k.dataset.act??'',+getComputedStyle(s).opacity,Math.round(f.getBoundingClientRect().x-x0),getComputedStyle(a).transform]),40)})()`);
for (let i = 0; i < 100 && !(await js(`__t.some((x)=>x[1]==='greet')&&__t.at(-1)[1]===''`)); i++) await sleep(100);
await js(`document.querySelector('#perch').dispatchEvent(new CustomEvent('act',{detail:'stroll'}))`); await sleep(11300); const t = JSON.parse(await js(`JSON.stringify(__t)`)); const of = (a) => t.filter((x) => x[1] === a);
const order = t.map((x) => x[1]).filter((x, i, all) => x !== all[i - 1]).filter(Boolean); ok('lands, greets, walks', order.slice(0, 3).join() === 'arrive,greet,stroll', order.join());
ok('stands still while greeting', of('greet').every((x) => x[3] === 0)); ok('bubble while greeting', of('greet').filter((x) => x[2] === 1).length > of('greet').length * .85); ok('hand waves', new Set(of('greet').map((x) => x[4])).size > 8);
ok('no bubble while walking', of('stroll').every((x) => x[2] === 0)); ok('walks', Math.min(...of('stroll').map((x) => x[3])) <= -95); ok('no jump down when it changes', !(await js(`document.querySelector('#perch .mascot').getAnimations().some(a=>a.animationName==='rise'&&a.playState==='running')`)));
const b = await js(`(()=>{const b=document.querySelector('#perch').getBoundingClientRect();return [b.right,b.top]})()`); let i = 0;
for (const ms of [120, 456, 672, 888]) { await js(`(()=>{const k=document.querySelector('#perch');k.dataset.act='greet';k.getAnimations({subtree:true}).filter(a=>/greet|say/.test(a.animationName)).forEach(a=>{a.pause();a.currentTime=${ms}})})()`); await sleep(60); await p.shot(`s33-${i++}`); }
console.log(`${r.filter(Boolean).length}/${r.length} errors ${await js('__errors.length')}`); process.exit(r.every(Boolean) ? 0 : 1);
