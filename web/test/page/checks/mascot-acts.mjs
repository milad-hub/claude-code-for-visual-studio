import { ok, sleep, start } from '../check.mjs';
const p = await start(900, 700); const { js, until, reload } = p; const place = `document.getElementById('perch')`; const act = () => js(`${place}.dataset.act??''`);
const play = (name) => js(`${place}.dispatchEvent(new CustomEvent('act',{detail:'${name}'}))`);

await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `{const real=window.setTimeout;window.setTimeout=(run,time,...rest)=>real(run,time===30000?1500:time,...rest);}` });
await reload();
ok('lands with a parachute', await until(`${place}.dataset.act==='arrive'`), await act());
ok('then says hi', await until(`${place}.dataset.act==='greet'`), await act());

const names = ['coffee', 'nap', 'bug', 'juggle', 'dance', 'jetpack', 'hat', 'skate', 'rain', 'weights', 'garden', 'plane', 'duck', 'gum', 'fishing', 'paint', 'snow', 'guitar', 'ghost', 'butterfly', 'balloon', 'rocket', 'newyear', 'lunar', 'valentine', 'nowruz', 'eid', 'easter', 'april', 'programmer', 'halloween', 'christmas', 'yalda', 'suri', 'sizdah', 'pi', 'leapday', 'patrick', 'earth', 'moonday', 'pirate', 'autumn', 'diwali', 'thanksgiving', 'hanukkah', 'friday', 'vacuum', 'dominoes', 'pizza', 'basket', 'server', 'hula', 'camp', 'puppy', 'cube', 'snail', 'rope', 'book'];
const wrong = [];
for (const name of names) {
  await play(name);
  const seen = await js(`(()=>{const e=${place};const a=e.getAnimations({subtree:true}).filter((a)=>a.id==='act');for(const x of a){x.pause();x.currentTime=x.effect.getTiming().duration*.4}return {act:e.dataset.act,moves:a.length,props:[...e.querySelectorAll('.mascot-prop')].filter((g)=>getComputedStyle(g).opacity>0).length,left:e.querySelector('.mascot-body').getBoundingClientRect().left,edge:document.getElementById('composer').getBoundingClientRect().left}})()`);
  if (seen.act !== name || seen.moves < 5 || !seen.props || seen.left < seen.edge) wrong.push(`${name} ${JSON.stringify(seen)}`);
}
ok('all acts move, show their things and stay over the box', !wrong.length, wrong.join('\n'));
await play('garden'); await play('coffee');
ok('a new act clears the old one', (await js(`${place}.querySelectorAll('.mascot-prop').length`)) === 2);
await js(`${place}.getAnimations({subtree:true}).filter((a)=>a.id==='act').forEach((a)=>a.finish())`);
ok('stands clean after an act', await until(`!${place}.querySelector('.mascot-prop')`), await act());
await js(`${place}.querySelector('.mascot').dispatchEvent(new MouseEvent('click'))`);
ok('a click shows another act', await act() !== '' && (await js(`${place}.querySelectorAll('.mascot').length`)) === 1, await act());

await p.click('#input'); await p.type('hello'); await js(`document.getElementById('send').click()`);
ok('leaves when a chat starts', await until(`${place}.hidden&&!${place}.querySelector('.mascot-prop')`));
ok('stays away while Claude asks', await until(`document.querySelector('.card .choice')`) && (await sleep(1800), await js(`${place}.hidden`)));
await js(`document.querySelector('.card .choice').click()`);
ok('comes back when the chat is quiet', await until(`!document.querySelector('.card')&&document.getElementById('working').hidden&&!${place}.hidden&&${place}.dataset.act==='peek'`, 30_000), await act());
ok('does not cover the last line', await js(`(()=>{const m=${place}.querySelector('.mascot').getBoundingClientRect();return [...document.querySelectorAll('#content > *')].filter((e)=>e.getClientRects().length).every((e)=>e.getBoundingClientRect().bottom<=m.top+1)})()`), await js(`(()=>{const m=${place}.querySelector('.mascot').getBoundingClientRect();return JSON.stringify([m.top,m.bottom,...[...document.querySelectorAll('#content > *')].filter((e)=>e.getClientRects().length).map((e)=>[e.id||e.className,e.getBoundingClientRect().bottom])])})()`));
await p.shot('chat');
await p.click('#input'); await p.type('a');
ok('leaves when you type', await until(`${place}.hidden`, 600));

await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await reload(); await until(`!${place}.hidden`); await sleep(600);
await js(`${place}.querySelector('.mascot').dispatchEvent(new MouseEvent('click'))`);
ok('stands still without animations', (await act()) === '' && (await js(`${place}.getAnimations({subtree:true}).length`)) === 0);
await p.finish();
