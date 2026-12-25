import { open, sleep } from './browser.mjs';
const r = []; const ok = (n, v, x = '') => { r.push(!!v); console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
const p = await open(900, 700); const js = (s) => p.run(s);
const until = async (condition, tries = 60) => { for (let i = 0; i < tries; i++) { if (await js(`!!(${condition})`)) return true; await sleep(100); } return false; };
const place = `document.getElementById('perch')`; const act = () => js(`${place}.dataset.act??''`);
const play = (name) => js(`${place}.dispatchEvent(new CustomEvent('act',{detail:'${name}'}))`);
const reload = async () => { await p.send('Page.reload'); await sleep(200); await until(`document.readyState==='complete'&&window.demoHost`); };

await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `{const real=window.setTimeout;window.setTimeout=(run,time,...rest)=>real(run,time===60000?1500:time,...rest);}` });
await reload();
ok('lands with a parachute', await until(`${place}.dataset.act==='arrive'`), await act());
ok('then says hi', await until(`${place}.dataset.act==='greet'`), await act());

const names = ['coffee', 'nap', 'bug', 'juggle', 'dance', 'jetpack', 'hat', 'skate', 'rain', 'weights', 'garden', 'plane', 'duck', 'gum', 'fishing', 'paint', 'snow', 'guitar', 'ghost', 'butterfly', 'balloon', 'rocket', 'newyear', 'lunar', 'valentine', 'nowruz', 'eid', 'easter', 'april', 'programmer', 'halloween', 'christmas'];
const wrong = [];
for (const name of names) {
  await play(name);
  const seen = await js(`(()=>{const e=${place};const a=e.getAnimations({subtree:true}).filter((a)=>a.id==='act');for(const x of a){x.pause();x.currentTime=x.effect.getTiming().duration*.4}return {act:e.dataset.act,moves:a.length,props:[...e.querySelectorAll('.mascot-prop')].filter((g)=>getComputedStyle(g).opacity>0).length,left:e.querySelector('.mascot-body').getBoundingClientRect().left,edge:document.getElementById('composer').getBoundingClientRect().left}})()`);
  if (seen.act !== name || seen.moves < 5 || !seen.props || seen.left < seen.edge) wrong.push(`${name} ${JSON.stringify(seen)}`);
}
ok('all acts move, show their things and stay over the box', !wrong.length, wrong.join('\n'));
await play('garden'); await play('coffee');
ok('a new act clears the old one', (await js(`${place}.querySelectorAll('.mascot-prop').length`)) === 2);
await js(`${place}.querySelector('.mascot').dispatchEvent(new MouseEvent('click'))`);
ok('a click shows another act', await act() !== '' && (await js(`${place}.querySelectorAll('.mascot').length`)) === 1, await act());

await p.click('#input'); await p.type('hello'); await js(`document.getElementById('send').click()`);
ok('leaves when a chat starts', await until(`${place}.hidden&&!${place}.querySelector('.mascot-prop')`));
ok('stays away while Claude asks', await until(`document.querySelector('.card .choice')`) && (await sleep(1800), await js(`${place}.hidden`)));
await js(`document.querySelector('.card .choice').click()`);
ok('comes back when the chat is quiet', await until(`!document.querySelector('.card')&&document.getElementById('working').hidden&&!${place}.hidden&&${place}.dataset.act==='peek'`, 200), await act());
ok('does not cover the last line', await js(`(()=>{const m=${place}.querySelector('.mascot').getBoundingClientRect();return [...document.querySelectorAll('#content > *')].filter((e)=>e.getClientRects().length).every((e)=>e.getBoundingClientRect().bottom<=m.top+1)})()`), await js(`(()=>{const m=${place}.querySelector('.mascot').getBoundingClientRect();return JSON.stringify([m.top,m.bottom,...[...document.querySelectorAll('#content > *')].filter((e)=>e.getClientRects().length).map((e)=>[e.id||e.className,e.getBoundingClientRect().bottom])])})()`));
await p.shot('s51-chat');
await p.click('#input'); await p.type('a');
ok('leaves when you type', await until(`${place}.hidden`, 5));

const dated = async (day) => {
  const { result } = await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `Math.random=()=>.99;{const Real=Date;window.Date=class extends Real{constructor(...a){a.length?super(...a):super('${day}T12:00:00')}};}` });
  await reload(); await until(`${place}.dataset.act==='greet'`); await until(`!['','greet'].includes(${place}.dataset.act??'')`, 200);
  const seen = await act(); await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: result.identifier });
  return seen;
};
const pumpkin = await dated('2026-10-31'); ok('a special day has its own act', pumpkin === 'halloween', pumpkin);
const usual = await dated('2026-06-10'); ok('other days have the usual acts', usual !== '' && names.indexOf(usual) < 22, usual);

await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await reload(); await until(`!${place}.hidden`); await sleep(600);
await js(`${place}.querySelector('.mascot').dispatchEvent(new MouseEvent('click'))`);
ok('stands still without animations', (await act()) === '' && (await js(`${place}.getAnimations({subtree:true}).length`)) === 0);
console.log(`${r.filter(Boolean).length}/${r.length} errors ${await js('__errors.length')} ${await js('__errors.join()')}`); process.exit(r.every(Boolean) && !(await js('__errors.length')) ? 0 : 1);
