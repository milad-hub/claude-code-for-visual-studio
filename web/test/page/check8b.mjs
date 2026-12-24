import { open, sleep } from './browser.mjs';
const p = await open(420, 420); await sleep(500);
const r = []; const ok = (n, v, x = '') => { r.push(v); console.log(v ? 'ok  ' : 'FAIL', n, x); };
await p.run(`document.querySelector('#model')?.click()`); await sleep(300);
await p.run(`[...document.querySelectorAll('.menu-row')].find(e=>/more models/i.test(e.textContent))?.click()`); await sleep(400);
const more = () => p.run(`(()=>{const r=[...document.querySelectorAll('.menu-row')];return [r.findIndex(e=>/more models/i.test(e.textContent)),r.length]})()`); const flip = async () => { await p.run(`[...document.querySelectorAll('.menu-row')].find(e=>/more models/i.test(e.textContent)).click()`); await sleep(150); };
const open5 = await more(); await flip(); const shut = await more(); await flip(); const again = await more();
ok('More models stays sixth and folds', open5[0] === 5 && shut[0] === 5 && shut[1] < open5[1] && again[1] === open5[1], JSON.stringify([open5, shut, again]));
const at = (top) => p.run(`(()=>{const l=document.querySelector('.menu-model .menu-list');l.scrollTop=${top};const b=l.getBoundingClientRect();const g=document.querySelector('.menu-group:has(.slider)').getBoundingClientRect();return {over:l.scrollHeight-l.clientHeight,gap:+(b.bottom-g.bottom).toFixed(2),h:Math.round(g.height),x:Math.round(g.left-b.left)}})()`);
const top = await at(0), end = await at(9999);
ok('list scrolls', top.over > 0, JSON.stringify(top)); ok('effort at bottom when scrolled up', top.gap <= 1 && Math.abs(top.gap-end.gap) < 1); ok('same place at the end', end.gap <= 1 && Math.abs(top.gap-end.gap) < 1, JSON.stringify(end));
await at(0); let hidden = 0; const n = await p.run(`document.querySelectorAll('.menu-row').length`);
for (let i = 0; i < n + 1; i++) { await p.key('ArrowDown', 'ArrowDown', 40); await sleep(30); hidden += await p.run(`(()=>{const s=document.querySelector('.menu-row.selected');const g=document.querySelector('.menu-group:has(.slider)');return !g.contains(s)&&s.getBoundingClientRect().bottom>g.getBoundingClientRect().top+1?1:0})()`); }
ok('arrow keys never select a covered row', hidden === 0, String(hidden)); await at(0); await p.shot('s8-fold'); ok('no page errors', await p.run('__errors.length===0'));
console.log(r.every(Boolean) ? 'ALL OK' : 'SOME FAILED'); p.stop(); process.exit();
