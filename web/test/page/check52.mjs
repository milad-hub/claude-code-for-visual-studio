import { open, sleep } from './browser.mjs';
const r = []; const ok = (n, v, x = '') => { r.push(!!v); console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
const p = await open(900, 700); const js = (s) => p.run(s);
const until = async (condition, tries = 60) => { for (let i = 0; i < tries; i++) { if (await js(`!!(${condition})`)) return true; await sleep(100); } return false; };
const place = `document.getElementById('perch')`; const act = () => js(`${place}.dataset.act??''`);
const reload = async () => { await p.send('Page.reload'); await sleep(200); await until(`document.readyState==='complete'&&window.demoHost`); };

const dated = async (day) => {
  const { result } = await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `Math.random=()=>.99;{const Real=Date;window.Date=class extends Real{constructor(...a){a.length?super(...a):super('${day}T12:00:00')}};}` });
  await reload(); await until(`${place}.dataset.act==='greet'`); await until(`!['','greet'].includes(${place}.dataset.act??'')`, 200);
  const seen = await act(); await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: result.identifier });
  return seen;
};
const pumpkin = await dated('2026-10-31'); ok('a special day has its own act', pumpkin === 'halloween', pumpkin);
const tip = async () => { await js(`document.dispatchEvent(new MouseEvent('mouseover'))`); await p.hover('#perch .mascot'); await sleep(750); return js(`(()=>{const t=document.querySelector('.tip'),m=document.querySelector('#perch .mascot').getBoundingClientRect();return t?[t.innerText,t.getBoundingClientRect().top>=m.bottom].join('|'):''})()`); };
const named = await tip(); ok('the tooltip names the day, below the character', named === 'Halloween\nPumpkins, costumes and sweets|true', named);
await p.shot('s52-tip');
const other = [await dated('2026-12-07'), await dated('2026-12-21'), await dated('2027-09-15')]; ok('so do days of other calendars', other.join() === 'hanukkah,yalda,autumn', other.join());
const usual = await dated('2026-06-10'); ok('other days have the usual acts', usual !== '' && !['halloween', 'hanukkah', 'yalda', 'autumn', 'christmas'].includes(usual), usual);
const none = await tip(); ok('no tooltip on other days', none === '', none);
const both = await dated('2026-03-17'); const names = await tip(); ok('two days on one date are both named', both === 'suri' && names.startsWith('Chaharshanbe Suri and St. Patrick’s Day\n'), names);
console.log(`${r.filter(Boolean).length}/${r.length} errors ${await js('__errors.length')} ${await js('__errors.join()')}`); process.exit(r.every(Boolean) && !(await js('__errors.length')) ? 0 : 1);
