import { ok, sleep, start } from '../check.mjs';

const page = await start(786, 796);
const { js, log, until } = page;
const keys = { Enter: 13, Backspace: 8, ArrowDown: 40, ArrowUp: 38, ' ': 32 };
const press = (key) => {
  const text = key === 'Enter' ? '\r' : key.length === 1 ? key : undefined;
  return page.send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: keys[key] ?? key.toUpperCase().charCodeAt(0), text });
};
const ask = async (id, tool, input) => {
  if (id !== 'k1') await sleep(1900);
  const request = { subtype: 'can_use_tool', tool_name: tool, input };
  await js(`demoHost.emit({kind:'cli',run:demoHost.log.filter((entry)=>entry.kind==='start').length,event:${JSON.stringify({ type: 'control_request', request_id: id, request })}})`);
  await until(`document.querySelector('#cards .card')&&document.getElementById('cards').dataset.id==='${id}'`);
  await sleep(600);
};
const answers = async () => (await log('answer')).filter(({ id }) => id.startsWith('k'));
const edit = { file_path: 'x/b.cs', old_string: 'a', new_string: 'b' };
const question = (text, multiSelect) => ({ question: text, header: text, multiSelect, options: [{ label: 'Red' }, { label: 'Blue' }] });

await ask('k1', 'Edit', edit);
await press('Enter');
ok('Enter takes the highlighted first choice', (await answers()).at(-1)?.allow === true, JSON.stringify(await answers()));

await ask('k2', 'Edit', edit);
for (const key of [...'add 1 or 2 itt', 'Backspace', ...'ems 2', 'Enter']) await press(key);
ok('a sentence typed by mistake approves nothing', (await answers()).length === 1, JSON.stringify(await answers()));
await press('ArrowDown');
await press('ArrowUp');
await press('Enter');
ok('the arrows and Enter still work', (await answers()).length === 2 && (await answers()).at(-1).allow, JSON.stringify(await answers()));

await ask('k3', 'AskUserQuestion', { questions: [question('Colour?', false)] });
ok('the first option is marked', await js(`document.activeElement===document.querySelector('.question input')&&!document.activeElement.checked`));
ok('the hint names Enter', await js(`document.querySelector('.question-hint').textContent.startsWith('Enter to select')`));
await press('Enter');
ok('Enter answers with the first option', (await answers()).at(-1).answers?.['Colour?'] === 'Red', JSON.stringify(await answers()));

await ask('k4', 'AskUserQuestion', { questions: [question('One?', false), question('Two?', true)] });
await press('Enter');
ok('Enter goes on to the next question', await js(`document.activeElement.type==='checkbox'&&!document.activeElement.checked`));
await press('ArrowDown');
await press('Enter');
ok('Enter ticks the marked box and waits', (await answers()).length === 3 && await js(`document.activeElement.checked`));
await press('Enter');
ok('the second Enter sends the answers', JSON.stringify((await answers()).at(-1).answers) === JSON.stringify({ 'One?': 'Red', 'Two?': 'Blue' }), JSON.stringify((await answers()).at(-1)));
await page.finish();
