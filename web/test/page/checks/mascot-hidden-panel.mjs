import { ok, sleep, start } from '../check.mjs';
const p = await start(900, 700); const { js, until, reload } = p; const place = `document.getElementById('perch')`;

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
ok('peeks in the first quiet chat', await until(`${place}.dataset.act==='peek'`, 30_000), await seen());
await p.click('#input'); await p.type('a'); await until(`${place}.hidden`); await until(`!${place}.hidden`); await sleep(2500);
ok('comes back without an entrance', !(await js(`${place}.hidden`)) && (await seen()) === 'arrive,greet,peek', await seen());
await js(`document.getElementById('new').click()`); await until(`document.querySelectorAll('.turn').length===0&&!${place}.hidden`); await sleep(3000);
ok('a new session has no entrance', !(await js(`${place}.hidden`)) && (await seen()) === 'arrive,greet,peek', await seen());
await p.finish();
