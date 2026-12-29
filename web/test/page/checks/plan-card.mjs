import { ok, sleep, start } from '../check.mjs';

const p = await start(620, 760, false);
const { js, until, log, last } = p;
await until(`!document.getElementById('input').disabled`);
await p.say('steps');
await until(`document.querySelectorAll('.step.tool').length>=3`);

const plan = '# Add tax once\n\nThe total counts tax twice.\n\n1. Fix the total\n   - keep `Tax` public\n2. Add a test\n\n```csharp\nvar total = 1;\n```';
const ask = async (id, tool = 'ExitPlanMode') => {
  await js(`demoHost.cli(${JSON.stringify({ type: 'control_request', request_id: id, session_id: 's1', request: { subtype: 'can_use_tool', tool_name: tool, tool_use_id: `t-${id}`, input: { plan } } })})`);
  await sleep(500);
};
const labels = () => js(`[...document.querySelectorAll('.card .choice > span:not(.esc)')].map((el)=>el.innerText).join('|')`);
const off = () => js(`[...document.querySelectorAll('.card .choice')].map((el)=>Number(el.disabled)).join('')`);
const places = () => js(`[...document.querySelectorAll('.plan-text .comment-line')].map((el)=>el.ariaLabel.replace('Comment on ','')).join('|')`);
const comment = async (on, text) => {
  await js(`[...document.querySelectorAll('.plan-text .comment-line')].find((el)=>el.ariaLabel==='Comment on ${on}').click()`);
  await sleep(80);
  await p.type(text);
};
const enter = () => p.key('Enter', 'Enter', 13, 0, '\r');

await ask('own-1');
ok('every part can be commented on', (await places()) === 'Add tax once|The total counts tax twice.|Fix the total|keep Tax public|Add a test|var total = 1;', await places());
ok('the plan does not open by itself', !(await log('previewEdit')).length);
await p.shot('card');
await js(`document.querySelector('.open-plan').click()`);
ok('Open in editor asks for the document', (await last('previewEdit'))?.id === 'own-1');
await js(`demoHost.emit({kind:'edited',id:'own-1',state:'changed'})`);
ok('typing there is said on the card', (await js(`document.querySelector('.card-edited').innerText`)) === 'You changed this plan in the editor. Yes uses your text.');
await js(`demoHost.emit({kind:'edited',id:'own-1',state:'closed'})`);
ok('closing it is said too', /Yes uses Claude’s plan\.$/.test(await js(`document.querySelector('.card-edited').innerText`)));

await comment('Fix the total', 'Use decimal 1');
await p.shot('typing');
ok('digits are typed, not chosen', !(await last('answer')) && (await js(`document.querySelector('.line-comment textarea').value`)) === 'Use decimal 1');
await enter();
await sleep(120);
ok('Enter saves the comment and answers nothing', !(await last('answer')) && (await js(`document.querySelector('.comment-text').innerText`)) === 'Use decimal 1');
ok('the last choice sends it', (await labels()).endsWith('|No, send 1 comment') && (await off()) === '110', await labels());
await comment('keep Tax public', 'Why?');
await enter();
await sleep(120);
await comment('Add a test', 'x');
await p.key('Escape', 'Escape', 27);
await sleep(120);
ok('Escape only leaves the box', !(await last('answer')) && (await labels()).endsWith('|No, send 2 comments'), await labels());
await p.shot('comments');
await js(`document.querySelector('.card .choice:last-of-type').click()`);
await sleep(150);
const said = await last('answer');
const text = '> Fix the total\n\nUse decimal 1\n\n> keep Tax public\n\nWhy?';
ok('Claude gets the comments with their places', said.allow === false && said.message.endsWith(`the user said:\nMy comments on the plan:\n\n${text}`), JSON.stringify(said));
ok('the document closes with the card', (await last('closePreview'))?.id === 'own-1');

await ask('own-2');
await comment('Add a test', 'Two tests');
await enter();
await sleep(120);
await js(`[...document.querySelectorAll('.comment-actions button')].find((el)=>el.innerText==='Remove').click()`);
ok('without comments all choices are back', (await labels()).endsWith('|No, keep planning') && (await off()) === '000', await labels());
await comment('Add a test', 'Two tests');
await enter();
await sleep(120);
await p.click('.card-reply');
await p.type('And be quick');
await enter();
await sleep(150);
ok('text in the reply box goes with the comments', (await last('answer')).message.endsWith('> Add a test\n\nTwo tests\n\nAnd be quick'), (await last('answer')).message);

await ask('own-4');
await comment('Add a test', 'Not saved yet');
ok('a comment counts while it is typed', (await labels()).endsWith('|No, send 1 comment') && (await off()) === '110', await labels());
await js(`document.querySelector('.card .choice:last-of-type').click()`);
await sleep(150);
ok('an open box is sent too', (await last('answer')).message.endsWith('> Add a test\n\nNot saved yet'), (await last('answer')).message);

await ask('own-5');
await comment('Add a test', 'Two tests');
await enter();
await sleep(120);
await js(`document.querySelector('.comment-actions button').click()`);
await p.type(' and more');
await p.key('Escape', 'Escape', 27);
await sleep(120);
ok('Escape brings the saved comment back', (await js(`document.querySelector('.comment-text').innerText`)) === 'Two tests' && (await labels()).endsWith('|No, send 1 comment'));
await js(`document.querySelector('.card .choice:last-of-type').click()`);
await sleep(150);

await ask('own-3');
await js(`document.querySelector('.card .choice:last-of-type').click()`);
await sleep(150);
ok('a plain No has no text', (await last('answer')).id === 'own-3' && (await last('answer')).message === undefined);
await p.finish();
