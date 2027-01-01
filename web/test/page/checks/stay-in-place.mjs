import { ok, sleep, start } from '../check.mjs';
const p = await start(700, 500); const { js, until } = p;
await until(`!document.getElementById('input').disabled`);
await js(`window.__run=()=>demoHost.log.filter((entry)=>entry.kind==='start').length`);
const emit = (event) => js(`demoHost.emit({kind:'cli',run:__run(),event:${JSON.stringify(event)}})`);
const ask = (id) => emit({ type: 'control_request', request_id: id, request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: `echo ${id}`, description: id } } });
const pick = () => js(`document.querySelector('.card .choice').click()`);
const shows = (text) => until(`document.querySelector('.card')?.innerText.includes(${JSON.stringify(text)})`);
const top = () => js(`document.getElementById('scroller').scrollTop`);
const scrollUp = () => js(`new Promise((done)=>{document.getElementById('scroller').scrollTop=120;requestAnimationFrame(()=>requestAnimationFrame(done))})`);
const gap = () => js(`(()=>{const s=document.getElementById('scroller');return s.scrollHeight-s.scrollTop-s.clientHeight})()`);
await p.say('go'); await until(`!!document.querySelector('.card .choice')`); await pick();
await until(`document.getElementById('send').ariaLabel!=='Stop'`);
for (const i of [1, 2, 3]) await emit({ type: 'assistant', uuid: `z${i}`, message: { content: [{ type: 'text', text: Array.from({ length: 12 }, (_, k) => `Line ${k} of answer ${i}`).join('\n\n') }] } });
await until(async () => (await gap()) < 2);

await js(`(()=>{document.getElementById('scroller').scrollTop=120;document.dispatchEvent(new Event('grow'))})()`); await sleep(100);
ok('text that grows in the moment of scrolling up does not move the chat', (await top()) === 120, await top());
await js(`document.getElementById('scroller').scrollTop=1e6`); await sleep(100);
await js(`(()=>{const more=document.createElement('p');more.style.height='300px';document.querySelector('.turn:last-child').append(more);document.dispatchEvent(new Event('grow'));more.id='more'})()`); await sleep(100);
ok('at the end it follows also a big piece', (await gap()) < 2, await gap());
await js(`document.getElementById('more').remove()`); await sleep(100);

await ask('one'); await shows('echo one'); await sleep(200);
ok('at the end, the chat stays at the end when a question comes', (await gap()) < 2, await gap());
await pick(); await until(`!document.querySelector('.card')`); await sleep(200);
ok('and after the answer', (await gap()) < 2, await gap());

await scrollUp();
await ask('two'); await ask('three'); await shows('echo two'); await sleep(200);
ok('scrolled up, a question does not move the chat', (await top()) === 120, await top());
await pick(); await shows('echo three'); await sleep(200);
ok('nor does an answer that is followed by another question', (await top()) === 120, await top());
await until(`!document.querySelector('.card')`); await sleep(600);
await scrollUp();
await ask('four'); await shows('echo four'); await pick(); await until(`!document.querySelector('.card')`); await sleep(200);
ok('nor the last answer', (await top()) === 120, await top());
await until(`document.getElementById('send').ariaLabel!=='Stop'`);

const rewind = async (label) => {
  await js(`document.querySelector('.bubble-rewind').click()`);
  await shows('Rewind to before this message?');
  await js(`[...document.querySelectorAll('.card .choice')].find((one)=>one.innerText.includes(${JSON.stringify(label)})).click()`);
};
for (const label of ['Fork session from here', 'Rewind conversation']) {
  await p.reload(); await until(`!document.getElementById('input').disabled`);
  await p.say('go'); await until(`!!document.querySelector('.card .choice')`); await pick();
  await until(`document.getElementById('send').ariaLabel!=='Stop'`);
  await js(`demoHost.emit({kind:'cli',run:demoHost.log.filter((entry)=>entry.kind==='start').length,event:{type:'system',subtype:'status',permissionMode:'plan'}})`);
  await until(`document.getElementById('composer').dataset.mode==='plan'`);
  const before = (await p.log('start')).length;
  await rewind(label);
  await until(async () => (await p.log('start')).length > before);
  const began = await p.last('start');
  ok(`${label} at the first message keeps Plan mode`, !began.resume && began.mode === 'plan', JSON.stringify(began));
}
const count = (await p.log('start')).length;
await js(`demoHost.emit({kind:'cli',run:demoHost.log.filter((entry)=>entry.kind==='start').length,event:{type:'system',subtype:'status',permissionMode:'plan'}})`);
await p.click('#new'); await until(async () => (await p.log('start')).length > count);
ok('a new session starts in your own last mode', (await p.last('start')).mode !== 'plan', JSON.stringify(await p.last('start')));
await p.finish();
