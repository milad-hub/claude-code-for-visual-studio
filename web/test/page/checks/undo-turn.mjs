import { ok, sleep, start } from '../check.mjs';

const p = await start(620, 860, false);
const { js, until, log, last } = p;
const file = (name) => `[...document.querySelectorAll('.review-file')].find((el)=>el.ariaLabel==='${name}')`;
const press = (within, name) => js(`(()=>{const button=[...${within}.querySelectorAll('button')].find((el)=>el.innerText.trim()==='${name}');button.focus();button.click()})()`);
const names = (within) => js(`[...${within}.querySelectorAll('button')].map((el)=>el.innerText.trim()).filter(Boolean).join('|')`);
const count = () => js(`document.querySelector('.review-bar').innerText.replace(/\\s+/g,' ').trim()`);
const open = async () => {
  await js(`(()=>{const line=document.querySelector('.turn-changes');line.focus();line.click()})()`);
  await until(`!!document.querySelector('.review')`);
  await sleep(200);
};

await until(`!document.getElementById('input').disabled`);
await p.say('fix');
await until(`!!document.querySelector('.card .choice')`);
await sleep(500);
ok('no line while the reply runs', await js(`!document.querySelector('.turn-changes')`));
await js(`document.querySelector('.card .choice').click()`);
ok('a line after the reply', await until(`/^1 file changed$/.test(document.querySelector('.turn-changes')?.innerText.trim())&&document.getElementById('send').ariaLabel!=='Stop'`));

await open();
await p.shot('page');
ok('it asks for this turn', await js(`(()=>{const asked=demoHost.log.findLast((x)=>x.kind==='turnChanges');return asked.prompt===demoHost.log.find((x)=>x.kind==='send').id&&!asked.next})()`));
ok('it counts the changes', (await count()) === '7 files, 0 of 4 changes kept Keep all', await count());
ok('the page says what it cannot know', await js(`/only watched in Bash and in a Git repository/.test(document.querySelector('.dialog').innerText)`));
const said = (name) => js(`${file(name)}.querySelector('.review-head').innerText.replace(/\\s+/g,' ').trim()`);
ok('changes by commands are listed', (await said('Shop.csproj')) === 'Shop.csproj src by a command +1 −1' && (await js(`/1\\.5\\.0/.test(${file('Shop.csproj')}.querySelector('.diff').innerText)`)), await said('Shop.csproj'));
ok('also a deleted file and one of a subagent', (await said('old.md')) === 'old.md docs deleted, by a command −2' && (await said('Rates.cs')) === 'Rates.cs src by a subagent', `${await said('old.md')} ${await said('Rates.cs')}`);
await js(`document.querySelector('.review ~ .review-hint').scrollIntoView({block:'end',behavior:'instant'})`);
await sleep(300);
await p.shot('others');
ok('without Undo or Keep', (await names(file('Shop.csproj'))) === '' && (await names(file('Rates.cs'))) === '');
await js(`${file('Shop.csproj')}.querySelector('.ghost').click()`);
ok('they open in the editor', /Shop\.csproj$/.test((await last('openFile')).path));
ok('a too large file only says so', (await names(file('prices.json'))) === '' && (await js(`/too large, so it cannot be undone here/.test(${file('prices.json')}.innerText)`)));
ok('one change needs no Undo file', (await names(file('Tax.cs'))) === 'Undo|Keep' && /^Undo file\|Undo\|Keep\|Undo\|Keep$/.test(await names(file('OrderTotal.cs'))), await names(file('OrderTotal.cs')));
ok('places are named', await js(`[...document.querySelectorAll('.review-place > :first-child')].map((el)=>el.innerText).join('|')==='Line 12|Line 27|Line 5|New file'`), await js(`[...document.querySelectorAll('.review-place > :first-child')].map((el)=>el.innerText).join('|')`));
await js(`${file('OrderTotal.cs')}.querySelector('.ghost').click()`);
ok('the arrow compares in Visual Studio', (await log('openTurnChange')).length === 1);

const first = `${file('OrderTotal.cs')}.querySelectorAll('.review-part')[0]`;
const second = `${file('OrderTotal.cs')}.querySelectorAll('.review-part')[1]`;
await press(first, 'Keep');
ok('Keep only marks', (await names(first)) === 'Kept' && (await count()).includes('1 of 4') && !(await log('undoChange')).length, await names(first));
ok('and keeps the focus', (await js(`document.activeElement.innerText.trim()`)) === 'Kept');
await press(first, 'Kept');
ok('a second click takes it back', (await names(first)) === 'Undo|Keep');
await press(first, 'Keep');

const row = `[...${second}.querySelectorAll('.commented')].find((el)=>/100 \\?/.test(el.innerText))`;
await js(`${row}.querySelector('.comment-line').focus()`);
ok('the plus names its line', (await js(`document.activeElement.ariaLabel`)) === 'Comment on line 27', await js(`document.activeElement.ariaLabel`));
await p.key('Enter', 'Enter', 13, 0, '\r');
await sleep(100);
await p.type('Take the limit from Settings.');
await p.key('Enter', 'Enter', 13, 0, '\r');
await sleep(120);
ok('Enter keeps the comment', await js(`/Take the limit from Settings\\./.test(${row}.querySelector('.line-comment').innerText)&&/1 comment/.test(document.querySelector('.review-foot').innerText)`));
await js(`${row}.querySelector('.comment-actions button').click()`);
await p.key('Escape', 'Escape', 27);
await sleep(100);
ok('Escape leaves only the comment', await js(`!!document.querySelector('.review')&&!${row}.querySelector('textarea')&&!!${row}.querySelector('.comment-text')`));
await p.shot('comment');
await js(`${second}.querySelector('.del').parentElement.querySelector('.comment-line').click()`);
await sleep(60);
await p.type('Why?');
await js(`document.querySelector('.line-comment.editing .comment-actions button').click()`);
await sleep(80);

await press(second, 'Undo');
await sleep(250);
ok('Undo names one change', await js(`(()=>{const sent=demoHost.log.findLast((x)=>x.kind==='undoChange');return sent.part===1&&/OrderTotal\\.cs$/.test(sent.path)})()`));
ok('and marks it', (await js(`${second}.classList.contains('undone')`)) && (await names(first)) === 'Kept' && (await count()).includes('1 of 3'), await count());
ok('with one change left Undo file goes', !(await names(file('OrderTotal.cs'))).includes('Undo file'));
await press(file('OrderTotalTests.cs'), 'Undo');
ok('a new file asks first', (await log('undoChange')).length === 1 && (await names(file('OrderTotalTests.cs'))).startsWith('Move to Recycle Bin?'), await names(file('OrderTotalTests.cs')));
await press(file('OrderTotalTests.cs'), 'Move to Recycle Bin?');
await sleep(250);
ok('then it goes', (await log('undoChange')).length === 2 && (await js(`/undone/.test(${file('OrderTotalTests.cs')}.innerText)&&!${file('OrderTotalTests.cs')}.querySelector('.review-part')`)));
await press(file('Tax.cs'), 'Undo');
await sleep(250);
ok('a refusal says why at the file', await js(`/was not undone: changed since/.test(${file('Tax.cs')}.innerText)&&/changed since, so it cannot be undone here/.test(${file('Tax.cs')}.innerText)`), await js(`${file('Tax.cs')}.innerText`));
await p.shot('undone');

await p.key('Escape', 'Escape', 27);
await sleep(150);
ok('Escape closes the page', await js(`!document.querySelector('.review')&&document.activeElement.classList.contains('turn-changes')`));
await open();
ok('comments and marks are still there', await js(`document.querySelectorAll('.comment-text').length===2`) && (await names(first)) === 'Kept');
await js(`document.querySelector('.review-foot .primary').click()`);
await sleep(200);
const sent = await last('send');
ok('the comments are one message', /^My comments on your changes:/.test(sent.text) && /`=> price > 100 \? price \* 0\.1m : 0;`\nTake the limit from Settings\./.test(sent.text) && /the old line 28 `=> price \* 0\.1m;`\nWhy\?/.test(sent.text), sent.text);
ok('and the page is closed', await js(`!document.querySelector('.review')`));

await js(`(()=>{
  const {cli}=demoHost;
  const at=(name)=>'C:/Work/Shop/'+name;
  const step=(id,name,diff,extra)=>{cli({type:'assistant',message:{id:'m'+id,content:[{type:'tool_use',id,name,input:{command:'x',prompt:'x',description:'x'}}]}});cli({type:'user',message:{content:[{type:'tool_result',tool_use_id:id,content:'ok'}]},tool_use_result:{bashEditDiff:diff,...extra}})};
  step('z1','Bash',{changedFiles:[at('a.cs'),at('b.cs'),at('temp.py')],createdFiles:[at('temp.py')]});
  step('z2','Bash',{changedFiles:[at('A.cs'),at('temp.py')],deletedFiles:[at('temp.py')]});
  window.agent=()=>step('z3','Agent',undefined,{toolsUsed:['Read','Edit']});
  window.end=()=>cli({type:'result',subtype:'success',session_id:'s'});
  end();
})()`);
const counted = () => js(`[...document.querySelectorAll('.turn-changes')].at(-1).innerText.trim()`);
ok('files changed by commands count, a temporary one does not', (await counted()) === '2 files changed', await counted());
await js(`agent();end()`);
ok('a subagent can have changed more', (await counted()) === '2 or more files changed', await counted());

await p.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 600, deviceScaleFactor: 1, mobile: false });
await js(`demoHost.emit({kind:'theme',background:'#ffffff',text:'#1e1e1e',link:'#0066bf',highlight:'#cccedb',button:'#5649b0',dark:false})`);
await until(`document.getElementById('send').ariaLabel!=='Stop'`);
await open();
ok('nothing is cut in a small window', await js(`document.querySelector('.dialog-body').scrollWidth<=document.querySelector('.dialog-body').clientWidth`));
await p.shot('small');
await p.finish();
