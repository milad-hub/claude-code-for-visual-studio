import { ok, sleep, start } from '../check.mjs';

const p = await start(560, 700, false);
const { js, last, log, until } = p;
const text = (selector) => js(`document.querySelector(${JSON.stringify(selector)})?.innerText.replace(/\\s+/g,' ').trim()??''`);
const press = (name, area = '.dialog') => js(`[...document.querySelectorAll('${area} button')].find((el)=>el.innerText.trim().startsWith(${JSON.stringify(name)})).click()`);
const shown = (selector) => js(`!!document.querySelector(${JSON.stringify(selector)})?.getClientRects().length`);
const ask = async () => {
  await p.click('#commands');
  await p.type('worktree');
  await sleep(150);
  await p.key('Enter', 'Enter', 13, 0, '\r');
  await until(`document.querySelector('.dialog h2')?.innerText==='New chat in a worktree'`);
};
const menu = async (name) => {
  await p.click('#tree');
  await sleep(100);
  await press(name, '.popup');
};

await js(`location.hash='trees'`);
await until(`!document.getElementById('input').disabled`);
ok('no mark in the main folder', !(await shown('#tree')) && !(await shown('#tree-bar')));

await p.click('#input');
await p.type('Fix the tax');
await ask();
ok('the name comes first', await js(`document.activeElement.matches('.dialog-input')`));
ok('nothing starts without a name', await js(`document.querySelector('.dialog-button.primary').disabled`));
await p.type('a&b');
ok('a name that is not safe cannot be used', await js(`document.querySelector('.dialog-button.primary').disabled`));
await js(`document.querySelector('.dialog-input').select()`);
await p.type('taken');
await p.key('Enter', 'Enter', 13, 0, '\r');
ok('a problem is shown in the dialog', await until(`document.querySelector('.dialog-note.bad')?.innerText.includes('the branch is in use')`));
await js(`document.querySelector('.dialog-input').select()`);
await p.type('tax fix');
ok('folder and branch are shown', /worktrees\\tax-fix Branch worktree-tax-fix/.test(await text('.dialog-facts')), await text('.dialog-facts'));
await p.shot('new');
await p.key('Enter', 'Enter', 13, 0, '\r');
ok('it says that it works on it', await until(`/Making the copy/.test(document.querySelector('.dialog').innerText)`));
ok('the chat opens in the copy', await until(`document.querySelector('#tree span')?.innerText==='tax-fix'`), await text('#tree'));
ok('with the name that was typed', (await last('newWorktree')).name === 'tax-fix');
ok('the dialog is gone', !(await shown('.dialog')));
ok('Visual Studio shows something else', /Visual Studio still shows the main folder/.test(await text('#tree-bar')));
ok('the text came along', (await js(`document.getElementById('input').value`)) === 'Fix the tax', await js(`document.getElementById('input').value`));
await p.key('Enter', 'Enter', 13, 0, '\r');
await sleep(600);
await p.shot('working');

await js(`document.querySelector('#tree-bar .dialog-link').click()`);
ok('its solution opens', (await log('openWorktreeSolution')).length === 1);
await js(`document.querySelector('#tree-bar .ghost').click()`);
ok('the line can be hidden', !(await shown('#tree-bar')) && (await shown('#tree')));

await js(`document.getElementById('send').click()`);
await until(`document.getElementById('send').ariaLabel!=='Stop'`);
await menu('Remove…');
ok('removing says what is lost', await until(`/exist only here and would be lost/.test(document.querySelector('.dialog')?.innerText)`));
ok('and what stays', /2 commits, kept on the branch worktree-tax-fix/.test(await text('.dialog-facts')), await text('.dialog-facts'));
ok('keeping is the first choice', (await js(`document.activeElement.innerText`)) === 'Keep it');
await sleep(300);
await p.shot('remove');
await press('Keep it');
ok('nothing was removed', !(await log('removeWorktree')).length && (await shown('#tree')));
await menu('Remove…');
await until(`!!document.querySelector('.dialog')`);
await press('Remove and lose 3 files');
ok('removing names the files it counted', (await last('removeWorktree')).files === 3);
ok('the chat is back in the main folder', await until(`document.getElementById('tree').hidden`));

await js(`document.getElementById('history').click()`);
await until(`document.querySelectorAll('.session-tree').length===2`);
ok('sessions of copies are marked', (await js(`[...document.querySelectorAll('.menu-sessions .session-tree')].map((el)=>el.innerText.trim()+(el.classList.contains('gone')?'-':'')).join()`)) === 'new-search,old-styles-');
await p.shot('list');
await js(`[...document.querySelectorAll('.menu-sessions .menu-row')].find((el)=>/Remove old styles/.test(el.innerText)).click()`);
ok('a removed copy cannot be opened', await until(`/worktree was removed/.test(document.getElementById('notice').innerText)`) && !(await log('openElsewhere')).length);
await sleep(300);
if (!(await shown('.menu-sessions'))) await js(`document.getElementById('history').click()`);
await until(`document.querySelectorAll('.menu-sessions .session-tree').length===2`);
await js(`[...document.querySelectorAll('.menu-sessions .menu-row')].find((el)=>/Faster product search/.test(el.innerText)).click()`);
ok('a session opens in its copy', await until(`document.querySelector('#tree span')?.innerText==='new-search'&&!!document.querySelector('.answer')`), await text('#tree'));
await menu('Back to the main folder');
ok('and the way back is there', await until(`document.getElementById('tree').hidden`));

await p.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 600, deviceScaleFactor: 1, mobile: false });
await ask();
await p.type('small');
await p.key('Enter', 'Enter', 13, 0, '\r');
await until(`!document.getElementById('tree').hidden`);
await sleep(300);
ok('nothing is cut in a small window', await js(`document.documentElement.scrollWidth<=innerWidth&&document.querySelector('#new').getBoundingClientRect().right<=innerWidth`));
await p.shot('small');
await p.finish();
