import { ok, sleep, start } from '../check.mjs';
const p = await start(620, 760, false); const { js, until, last } = p; const value = () => js(`document.getElementById('input').value`);
const bar = () => js(`!document.querySelector('.quote-bar').hidden`); const active = () => js(`document.activeElement.id||document.activeElement.className||document.activeElement.textContent`);
const place = (find, part = 0, scroll = false) => js(`(()=>{const w=document.createTreeWalker([...document.querySelectorAll('.answer')].at(-1),NodeFilter.SHOW_TEXT);while(w.nextNode()){const i=w.currentNode.data.indexOf(${JSON.stringify(find)});if(i<0)continue;const r=new Range();r.setStart(w.currentNode,i);r.setEnd(w.currentNode,i+${find.length});if(${scroll})r.startContainer.parentElement.scrollIntoView({block:'center',behavior:'instant'});const b=r.getBoundingClientRect();return [${part}?b.right-1:b.left+1,b.y+b.height/2]}})()`);
const mouse = (type, [x, y], more = {}) => p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more });
const drag = async (from, to) => { await place(from, 0, true); await sleep(150); const a = await place(from); const b = await place(to, 1); const during = await p.drag(a, b, bar); await sleep(80); return during; };
await until(`!document.getElementById('input').disabled`); await p.say('fix'); await until(`!!document.querySelector('.card .choice')`); await js(`[...document.querySelectorAll('.card .choice')].find(x=>/^1?\\s*Yes$/.test(x.innerText.trim())).click()`);
await until(`document.getElementById('send').ariaLabel!=='Stop'&&/What changed/.test([...document.querySelectorAll('.answer')].at(-1)?.innerText)`);

ok('no bar without a selection', !(await bar()));
const during = await drag('The total was off', 'tests pass'); ok('it waits until the mouse is up', !during && await bar());
const seen = await js(`(()=>{const b=document.querySelector('.quote-bar').getBoundingClientRect(),r=getSelection().getRangeAt(0).getBoundingClientRect();return {b:[b.left,b.top,b.right,b.bottom],r:[r.left,r.top,r.right,r.bottom],w:innerWidth,h:innerHeight}})()`);
ok('it is near the text and covers none of it', (seen.b[3] <= seen.r[1] || seen.b[1] >= seen.r[3]) && Math.min(Math.abs(seen.b[3] - seen.r[1]), Math.abs(seen.b[1] - seen.r[3])) < 12 && seen.b[0] >= 0 && seen.b[2] <= seen.w, JSON.stringify(seen)); await p.shot('bar');
await js(`document.getElementById('input').value='Why twice?'`);
await p.click('.quote-bar button', 0);
ok('Quote puts it before the typed text', (await value()) === '> The total was off because tax was added twice. I fixed it and the tests pass\n\nWhy twice?', await value()); ok('the cursor is at the end and the bar is gone', (await active()) === 'input' && !(await bar()) && await js(`(()=>{const i=document.getElementById('input');return i.selectionStart===i.value.length})()`));

await drag('What changed', 'adds tax once'); await p.click('.quote-bar button', 1);
const box = () => js(`document.querySelector('.aside-form textarea').value`);
ok('Ask opens the side panel with it, ready for the question', /^> What changed\n(>.*\n)*> .*adds tax once\n\n$/.test(await box()) && await js(`!!document.activeElement.closest('.aside-form')`), JSON.stringify(await box())); ok('nothing is sent yet', !(await last('sideQuestion'))); await sleep(350); await p.shot('ask');
await p.type('Why?'); await p.key('Enter', 'Enter', 13, 0, '\r'); await until(`demoHost.log.some(x=>x.kind==='sideQuestion')`); ok('then the question goes with the quote', /^> What changed\n[\s\S]*\n\nWhy\?$/.test((await last('sideQuestion')).question), JSON.stringify(await last('sideQuestion'))); await js(`document.querySelector('.aside-panel [aria-label="Close"]').click()`);

await drag('The total', 'was off'); await p.key('Escape', 'Escape', 27); ok('Esc hides it and keeps the selection', !(await bar()) && await js(`String(getSelection())==='The total was off'`));
await drag('The total', 'was off'); await p.key('Tab', 'Tab', 9); ok('Tab goes to it', (await active()) === 'Quote' && await js(`String(getSelection())==='The total was off'`), await active()); await p.key('Enter', 'Enter', 13, 0, '\r'); ok('a second quote comes after the first', /^> The total was off because.*\n\n> The total was off\n\nWhy twice\?$/.test(await value()), await value());
await drag('The total', 'was off'); const top = await js(`document.getElementById('scroller').scrollTop`); await js(`document.getElementById('scroller').scrollBy({top:60,behavior:'instant'})`); await sleep(80); ok('scrolling hides it', !(await bar()), `${top} ${await js(`document.getElementById('scroller').scrollTop`)}`);
await drag('The total', 'was off'); const [x, y] = await place('What changed'); await mouse('mousePressed', [x, y]); await mouse('mouseReleased', [x, y]); await sleep(80); ok('a click elsewhere hides it', !(await bar()));

const [a, b] = await place('What changed'); for (const clickCount of [1, 2, 3]) { await mouse('mousePressed', [a, b], { clickCount }); await mouse('mouseReleased', [a, b], { clickCount }); } await sleep(80); ok('three clicks take the paragraph', await bar() && await js(`String(getSelection()).trim()==='What changed'`));
await mouse('mousePressed', [a + 5, b], { button: 'right', buttons: 2 }); await mouse('mouseReleased', [a + 5, b], { button: 'right' }); await sleep(80);
ok('the right-click menu has them too', (await js(`[...document.querySelectorAll('.popup-row')].map(x=>x.innerText.replace(/\\s+/g,' ')).join('|')`)) === 'Copy Ctrl+C|Quote|Ask a side question' && !(await bar()), await js(`document.querySelector('.popup')?.innerText`)); await p.shot('menu');
await js(`document.getElementById('input').value=''`); await js(`document.querySelectorAll('.popup-row')[1].click()`); ok('and quotes from there', (await value()) === '> What changed\n\n', await value());
await js(`(()=>{const r=new Range();r.selectNodeContents(document.querySelector('.bubble-text'));getSelection().removeAllRanges();getSelection().addRange(r)})()`); await sleep(80); ok('not for my own messages', !(await bar()));
await js(`(()=>{const r=new Range();r.setStart(document.querySelector('.bubble-text').firstChild,0);r.setEnd([...document.querySelectorAll('.answer')].at(-1).firstChild,1);getSelection().removeAllRanges();getSelection().addRange(r)})()`); await sleep(80); ok('and not across messages', !(await bar()));
await p.finish();
