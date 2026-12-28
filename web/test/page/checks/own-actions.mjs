import { ok, sleep, start } from '../check.mjs';
const p = await start(620, 700, false); const { js, until, last } = p; const file = { name: 'Order.cs', path: 'C:\\Work\\Shop\\Order.cs', from: 3, to: 5 };
const code = (action, prompt) => js(`demoHost.emit(${JSON.stringify({ kind: 'code', action, prompt, files: [file] })})`);
const text = () => js(`document.querySelector('.dialog')?.innerText??''`); const press = (name) => js(`[...document.querySelectorAll('.dialog button')].find(e=>e.innerText.trim().startsWith(${JSON.stringify(name)})).click()`);
const fill = (key, words) => js(`document.querySelector('.dialog [data-key="${key}"]').value=${JSON.stringify(words)}`);
const add = async (name, prompt) => { await press('Add action'); await fill('name', name); await fill('prompt', prompt); await press('Save'); await sleep(100); };
await until(`!document.getElementById('input').disabled`);

await p.click('#commands'); await js(`[...document.querySelectorAll('.menu-row')].find(e=>e.innerText.includes('Right-click actions')).click()`); await until(`!!document.querySelector('.dialog')`); await sleep(100);
ok('at first there are none', (await text()).includes('No actions of your own yet.'), await text());
await press('Add action'); ok('the name comes first', (await js(`document.activeElement.dataset.key`)) === 'name'); await p.shot('form');
await fill('prompt', 'Faster:'); await press('Save'); await sleep(100); ok('an action needs a name', (await text()).includes('Give the action a name of up to 40 characters.') && (await js(`document.querySelector('.dialog [data-key="prompt"]').value`)) === 'Faster:', await text());
await fill('name', 'Find slow parts'); await press('Save'); await sleep(100);
ok('a saved one is in the list', (await js(`[...document.querySelectorAll('.dialog-row .dialog-label')].map(e=>e.innerText).join()`)) === 'Find slow parts', await text());
for (const name of ['Two', 'Three', 'Four', 'Five']) await add(name, `${name}:`);
await p.shot('list'); await press('Add action'); await sleep(50); ok('there is room for five', (await text()).includes('There is room for 5 actions.') && (await js(`document.querySelectorAll('.dialog-row').length`)) === 5, await text());
await press('Two'); await fill('prompt', 'Second:'); await press('Save'); await sleep(100); ok('one can be changed', JSON.stringify((await last('saveOwnActions')).items[1]) === '{"name":"Two","prompt":"Second:"}');
await press('Three'); await press('Remove'); await press('Remove for good?'); await sleep(100); ok('and removed', (await js(`[...document.querySelectorAll('.dialog-row .dialog-label')].map(e=>e.innerText).join()`)) === 'Find slow parts,Two,Four,Five', await text());
await js(`document.querySelector('.dialog-close').click()`);

await code('own', 'Find slow parts:\nand explain'); await until(`demoHost.log.some(x=>x.kind==='send')`);
ok('an own action sends its prompt with the lines', (await last('send')).text.startsWith('Find slow parts:\nand explain [@Order.cs:3-5]\n\n<attached_files>'), (await last('send')).text);
for (const [action, words] of [['review', 'Review this code'], ['test', 'Write tests for this code'], ['document', 'Write documentation comments']]) {
  await code(action); await sleep(150); ok(`${action} has its own text`, (await js(`document.getElementById('queue').innerText`)).includes(words), await js(`document.getElementById('queue').innerText`));
}
await p.shot('queue');
await p.finish();
