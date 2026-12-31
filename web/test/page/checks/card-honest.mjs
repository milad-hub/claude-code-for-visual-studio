import { ok, sleep, start } from '../check.mjs';

const p = await start(700, 700);
const { js, until, log } = p;
await until(`!document.getElementById('input').disabled`);
await p.say('go');
await until(`!!document.querySelector('.card .choice')`);
await js(`document.querySelector('.card .choice').click()`);
await until(`document.getElementById('send').ariaLabel!=='Stop'`);

const ask = (id, tool_name, input) => {
  const event = { type: 'control_request', request_id: id, request: { subtype: 'can_use_tool', tool_name, input } };
  return js(`demoHost.emit({kind:'cli',run:demoHost.log.filter((entry)=>entry.kind==='start').length,event:${JSON.stringify(event)}})`);
};
const answers = async () => (await log('answer')).map(({ id }) => id).join();
const card = () => js(`document.querySelector('.card')?.innerText??''`);
const click = async (clickCount, place = '.card .choice') => {
  const at = JSON.parse(await js(`(()=>{const r=document.querySelector('${place}').getBoundingClientRect();return JSON.stringify({x:r.x+Math.min(30,r.width/2),y:r.y+r.height/2})})()`));
  for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount });
};

const before = await answers();
await ask('own-first', 'Bash', { command: 'echo one' });
await ask('own-second', 'Bash', { command: 'echo two' });
await until(`document.querySelector('.card')?.innerText.includes('echo one')`);
await sleep(700);
await click(1);
await until(`document.querySelector('.card')?.innerText.includes('echo two')`);
await click(2);
await sleep(200);
ok('a double click answers one question only', (await answers()) === `${before},own-first`, await answers());
await sleep(600);
await click(1);
await until(`!document.querySelector('.card')`);
ok('a later click answers the next question', (await answers()) === `${before},own-first,own-second`, await answers());

await ask('own-hidden', 'Bash', { command: 'echo a\u200bb' });
await until(`document.querySelector('.card')?.innerText.includes('echo a')`);
ok('a sign without width is shown', (await card()).includes('echo a⟨U+200B⟩b'), await card());
await js(`document.querySelector('.card .choice').click()`);
await until(`!document.querySelector('.card')`);

const edit = { file_path: 'D:/demo/a.cs', old_string: 'one', new_string: 'two' };
await ask('own-all', 'Edit', { ...edit, replace_all: true });
await until(`document.querySelector('.card')?.innerText.includes('a.cs')`);
ok('an edit of every match says so', (await card()).includes('Replaces every match in this file.'), await card());
await js(`document.querySelector('.card .choice').click()`);
await js(`demoHost.emit({kind:'answered',id:'own-all'})`);
await until(`!document.querySelector('.card')`);
await ask('own-single', 'Edit', edit);
await until(`document.querySelector('.card')?.innerText.includes('a.cs')`);
ok('a single edit does not', !(await card()).includes('every match'), await card());
await js(`document.querySelector('.card .choice').click()`);
await js(`demoHost.emit({kind:'answered',id:'own-single'})`);
await until(`!document.querySelector('.card')`);

await ask('own-parts', 'Edit', { file_path: 'D:/demo/b.cs', old_string: 'a\nb\nc\nd\ne', new_string: 'A\nb\nc\nd\nE' });
await until(`!!document.querySelector('.part input')`);
await click(1, '.part input');
ok('an early click leaves the parts alone', await js(`document.querySelector('.part input').checked`));
await sleep(600);
await click(1, '.part input');
ok('a later click takes a part out', !(await js(`document.querySelector('.part input').checked`)));
await p.finish();
