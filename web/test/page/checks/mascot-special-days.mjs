import { ok, sleep, start } from '../check.mjs';
const p = await start(900, 700); const { js, until, reload } = p; const place = `document.getElementById('perch')`; const act = () => js(`${place}.dataset.act??''`);

const rests = [];
const dated = async (day, quick = true) => {
  const { result } = await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `Math.random=()=>.99;window.__hidden=false;Object.defineProperty(document,'hidden',{get:()=>window.__hidden});${quick ? '{const real=window.setTimeout;window.setTimeout=(run,time,...rest)=>real(run,time===20000?300:time,...rest);}' : ''}{const Real=Date;window.Date=class extends Real{constructor(...a){a.length?super(...a):super('${day}T12:00:00')}};}` });
  await reload(); await until(`${place}.dataset.act==='greet'`); const from = Date.now(); await until(`!['','greet'].includes(${place}.dataset.act??'')`, 40_000); rests.push(Date.now() - from - 2400);
  const seen = await act(); await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: result.identifier });
  return seen;
};
const pumpkin = await dated('2026-10-31'); ok('a special day has its own act', pumpkin === 'halloween', pumpkin);
const tip = async () => { await js(`document.dispatchEvent(new MouseEvent('mouseover'))`); await p.hover('#perch .mascot'); await sleep(750); return js(`(()=>{const t=document.querySelector('.tip'),m=document.querySelector('#perch .mascot').getBoundingClientRect();return t?[t.innerText,t.getBoundingClientRect().top>=m.bottom].join('|'):''})()`); };
const named = await tip(); ok('the tooltip names the day, below the character', named === 'Halloween\nPumpkins, costumes and sweets|true', named);
await p.shot('tip');
ok('it follows the greeting at once', rests[0] < 2000, rests.join());
await p.click('#input'); await p.type('hello'); await js(`document.getElementById('send').click()`); await until(`document.querySelector('.card .choice')`); await js(`document.querySelector('.card .choice').click()`); const gone = await until(`${place}.hidden&&!${place}.dataset.act`); await sleep(1500); await js(`document.getElementById('new').click()`);
ok('it plays again in a new session', gone && await until(`${place}.dataset.act==='halloween'`), await act());
const hide = (on) => js(`window.__hidden=${on};document.dispatchEvent(new Event('visibilitychange'))`);
await js(`${place}.dispatchEvent(new CustomEvent('act',{detail:'greet'}))`); await until(`!${place}.dataset.act`); await hide(true); await sleep(1200); const away = await act(); await hide(false);
ok('it plays again when the panel is shown', away === '' && await until(`${place}.dataset.act==='halloween'`), `${away} ${await act()}`);
const other = [await dated('2026-12-07'), await dated('2027-09-15')]; ok('so do days of other calendars', other.join() === 'hanukkah,autumn', other.join());
const usual = await dated('2026-06-10', false); const tall = ['jetpack', 'rain', 'plane', 'balloon', 'rocket']; ok('other days start with a tall act', tall.includes(usual), usual);
const more = JSON.parse(await js(`JSON.stringify(Array.from({length:40},()=>{${place}.querySelector('.mascot').dispatchEvent(new MouseEvent('click'));return ${place}.dataset.act}))`)); ok('tall acts play only once', new Set(more).size > 25 && !more.some((name) => tall.includes(name)), more.join());
const none = await tip(); ok('no tooltip on other days', none === '', none);
const both = await dated('2026-03-17'); const names = await tip(); ok('two days on one date are both named', both === 'suri' && names.startsWith('Chaharshanbe Suri and St. Patrick’s Day\n'), names);
ok('it rests for 20 seconds after the entrance', rests[3] >= 19000 && rests[3] < 26000, rests.join());
await p.finish();
