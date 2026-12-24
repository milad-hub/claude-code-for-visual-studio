import { open, sleep } from './browser.mjs';
const p = await open(420, 800); await sleep(500); const r = []; const ok = (n, v, x = '') => { r.push(v); console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
const body = () => p.run(`document.querySelector('.dialog')?.innerText ?? ''`);
await p.run(`document.getElementById('input').focus()`); await p.type('/usage'); await sleep(80); await p.key('Enter', 'Enter', 13); await sleep(500);
const before = await body(); ok('ready-made limits', /5-hour limit/.test(before) && /Weekly limit/.test(before), before.slice(0, 300));
const src = await p.run(`JSON.stringify(demoHost.log.slice(-6).map(c=>c.kind))`); console.log(src);
ok('no page errors', await p.run('__errors.length===0')); console.log(r.every(Boolean) ? 'ALL OK' : 'SOME FAILED'); p.stop(); process.exit();
