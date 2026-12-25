import { open, sleep } from './browser.mjs';
const r = []; const ok = (n, v, x = '') => { r.push(!!v); console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
const p = await open(900, 700); const js = (s) => p.run(s);
const until = async (condition, tries = 60) => { for (let i = 0; i < tries; i++) { if (await js(`!!(${condition})`)) return true; await sleep(100); } return false; };
const place = `document.getElementById('perch')`; const act = () => js(`${place}.dataset.act??''`);
const reload = async () => { await p.send('Page.reload'); await sleep(200); await until(`document.readyState==='complete'&&window.demoHost`); };

const seen = () => js(`__acts.join()`);
const watch = () => js(`(()=>{window.__acts=[];const e=${place};let last='';new MutationObserver(()=>{const n=e.dataset.act??'';if(n&&n!==last)__acts.push(n);last=n}).observe(e,{attributes:true,attributeFilter:['data-act']});if(e.dataset.act)__acts.push(last=e.dataset.act)})()`);
const hide = (on) => js(`window.__hidden=${on};document.dispatchEvent(new Event('visibilitychange'))`);
await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `{const Real=Date;window.Date=class extends Real{constructor(...a){a.length?super(...a):super('2026-06-10T12:00:00')}};}window.__hidden=false;Object.defineProperty(document,'hidden',{get:()=>window.__hidden});{const real=window.setTimeout;window.setTimeout=(run,time,...rest)=>real(run,time===30000?1500:time,...rest);}` });

await reload(); await watch(); await until(`${place}.dataset.act==='arrive'`); await hide(true); await until(`!${place}.dataset.act`); await sleep(1500); await hide(false); await sleep(4000);
ok('hiding the panel ends the entrance', (await seen()) === 'arrive', await seen());

await reload(); await watch(); await until(`${place}.dataset.act==='greet'`); await until(`!${place}.dataset.act`);
await hide(true); await sleep(2500); await hide(false); await sleep(4000);
ok('nothing plays when the panel is shown again', (await seen()) === 'arrive,greet' && !(await js(`${place}.hidden`)), await seen());
await p.click('#input'); await p.type('hello'); await js(`document.getElementById('send').click()`); await until(`document.querySelector('.card .choice')`); await js(`document.querySelector('.card .choice').click()`);
ok('peeks in the first quiet chat', await until(`${place}.dataset.act==='peek'`, 200), await seen());
await p.click('#input'); await p.type('a'); await until(`${place}.hidden`); await until(`!${place}.hidden`); await sleep(2500);
ok('comes back without an entrance', !(await js(`${place}.hidden`)) && (await seen()) === 'arrive,greet,peek', await seen());
await js(`document.getElementById('new').click()`); await until(`document.querySelectorAll('.turn').length===0&&!${place}.hidden`); await sleep(3000);
ok('a new session has no entrance', !(await js(`${place}.hidden`)) && (await seen()) === 'arrive,greet,peek', await seen());
console.log(`${r.filter(Boolean).length}/${r.length} errors ${await js('__errors.length')} ${await js('__errors.join()')}`); process.exit(r.every(Boolean) && !(await js('__errors.length')) ? 0 : 1);
