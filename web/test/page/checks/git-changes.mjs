import { ok, sleep, start } from '../check.mjs';
const p = await start(620, 700, false); const { js, until, last } = p; const value = () => js(`document.getElementById('input').value`);
const rows = () => js(`[...document.querySelectorAll('.menu-row .menu-label')].map(x=>x.textContent).join('|')`);
const type = (text) => js(`(()=>{const i=document.getElementById('input');i.focus();i.setRangeText(${JSON.stringify(text)},i.selectionStart,i.selectionEnd,'end');i.dispatchEvent(new Event('input'))})()`);
const key = (name) => js(`document.getElementById('input').dispatchEvent(new KeyboardEvent('keydown',{key:'${name}',bubbles:true,cancelable:true}))`);
const choose = async (name) => { await js(`document.getElementById('commands').click()`); await js(`[...document.querySelectorAll('.menu-row')].find(x=>x.querySelector('.menu-label').textContent==='${name}').click()`); };
await until(`!document.getElementById('input').disabled`);

await type('Look at @'); await until(`document.querySelectorAll('.menu-row').length===8`);
ok('@ offers the changes, the branch and three commits before the files', (await rows()).startsWith('Uncommitted changes, 3 files|Changes of feat/tax["1"], 2 files|Commit 0a2b3c4|Commit 1a2b3c4|Commit 2a2b3c4|OrderTotal.cs'), await rows()); await p.shot('menu');
await type('order'); await until(`document.querySelectorAll('.menu-row').length===2`); ok('a word that fits no change leaves the files', (await rows()) === 'OrderTotal.cs|OrderTotalTests.cs', await rows());
await key('Enter'); ok('a file is still written as before', (await value()) === 'Look at @src/OrderTotal.cs ', await value());
await type('@old'); await until(`document.querySelector('.menu:not(.leaving) .menu-label')?.textContent==='Commit 4a2b3c4'`); await key('Enter'); ok('a commit is found by its title and becomes an attachment', (await value()) === 'Look at @src/OrderTotal.cs [@Commit 4a2b3c4] ', await value());
await type('@feat'); await until(`document.querySelector('.menu:not(.leaving) .menu-label')?.textContent.startsWith('Changes of feat')`); await key('Enter'); ok('odd signs in a branch name are left out', (await value()).endsWith('[@Changes of feat/tax 1 , 2 files] '), await value());
ok('nothing is sent yet', await js(`!demoHost.log.some(x=>x.kind==='send')`)); ok('Git is asked once per menu', (await js(`demoHost.log.filter(x=>x.kind==='gitItems').length`)) === 3);

const draft = await value();
await choose('Review my changes'); await until(`demoHost.log.some(x=>x.kind==='send')`); const review = await last('send');
ok('Review sends at once', review.text.startsWith('Review my uncommitted changes in Shop for bugs, risks and parts that are hard to read. Change nothing yet: [@Uncommitted changes, 3 files]\n'), review.text);
ok('the list of files goes beside the message and names no file for sending', /Staged:\nM src\/OrderTotal\.cs/.test(review.pasted?.[0]) && !review.paths, JSON.stringify(review)); ok('the text in the box stays', (await value()) === draft, await value());
await sleep(200); await p.shot('review');
await choose('Write a commit message'); await until(`demoHost.log.filter(x=>x.kind==='send').length===2||document.getElementById('queue').innerText`);
ok('a commit message is asked for the staged changes only', /Write a commit message for my staged changes in Shop, in the style of the last 10 commits\. Do not commit\./.test(await js(`document.body.innerText`)));

await js(`location.hash='nogit'`); const before = await js(`demoHost.log.filter(x=>x.kind==='send').length`); await choose('Review my changes'); await sleep(200);
ok('without a repository it says so and sends nothing', (await js(`document.body.innerText`)).includes('is not in a Git repository') && (await js(`demoHost.log.filter(x=>x.kind==='send').length`)) === before);
await p.finish();
