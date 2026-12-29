import { ok, sleep, start } from '../check.mjs';

const p = await start(620, 760, false);
const { js, until, log, last } = p;
const text = (selector) => js(`document.querySelector(${JSON.stringify(selector)})?.innerText.replace(/\\s+/g,' ').trim()`);
const hits = () => js(`[...document.querySelectorAll('#panel-place .menu-row:has(.found-text) .menu-label')].map((el)=>el.innerText).join('|')`);
const open = async () => {
  await js(`document.getElementById('history').click()`);
  await sleep(300);
};
const clear = () => js(`(()=>{const box=document.querySelector('.menu-filter');box.value='';box.dispatchEvent(new Event('input',{bubbles:true}));box.focus()})()`);
const searches = async () => (await log('searchSessions')).map(({ query }) => query);

await until(`!document.getElementById('input').disabled`);
await open();
await p.type('ta');
await sleep(400);
ok('two letters search only titles', !(await searches()).length && (await js(`document.querySelector('.search-progress').hidden`)));
await p.type('x is added');
ok('the messages are searched after a pause', await until(`/^Found in the messages of 1 session$/.test(document.querySelector('.search-progress').innerText)`), await text('.search-progress'));
ok('once, with the whole text', (await searches()).join('|') === 'tax is added', (await searches()).join('|'));
ok('a match shows its sentence', (await hits()) === 'Upgrade the build' && (await js(`document.querySelector('.found-text mark').innerText`)) === 'tax is added', await hits());
await clear();
await sleep(100);
ok('without text all sessions are back', (await js(`document.querySelectorAll('#panel-place .menu-row').length`)) === 5 && !(await hits()));
await p.type('tax');
await until(`/^Found in the messages of 2 sessions$/.test(document.querySelector('.search-progress').innerText)`);
ok('both are listed', (await hits()) === 'Add a checkout page|Upgrade the build', await hits());
ok('with how often', /3 times/.test(await text('#panel-place .menu-row:has(.found-text)')), await text('#panel-place .menu-row:has(.found-text)'));
await p.shot('found');
await clear();
await p.type('zebra');
ok('nothing found says so', await until(`document.querySelector('.search-progress').innerText==='Not found in any message'`));

await clear();
await p.type('total');
await until(`document.querySelectorAll('.found-text').length===1`);
ok('titles come first', (await js(`document.querySelector('#panel-place .menu-row.selected').innerText`)).startsWith('Fix the order total'));
await p.key('ArrowDown', 'ArrowDown', 40);
await p.key('Enter', 'Enter', 13, 0, '\r');
ok('Enter opens the session at the message', await until(`document.getElementById('title').innerText.trim()==='Add a checkout page'&&!!document.querySelector('.answer[data-id=h1]')`), await text('#title'));
ok('and finds the text there', (await until(`!document.getElementById('find').hidden&&document.querySelector('#find input').value==='total'&&/^1 of/.test(document.querySelector('.find-count').innerText)`)), await text('.find-count'));
await sleep(200);
await p.shot('opened');
await p.key('Escape', 'Escape', 27);

await js(`location.hash='slow'`);
await open();
await p.type('tax');
await until(`!!document.querySelector('.stop-search')`);
ok('it can be stopped', /^Searching messages, \d sessions left Stop$/.test(await text('.search-progress')), await text('.search-progress'));
await js(`document.querySelector('.stop-search').click()`);
ok('Stop reaches the host', (await last('searchSessions')).query === '' && !(await js(`!!document.querySelector('.stop-search')`)));
await clear();
await p.type('tax');
await until(`!!document.querySelector('.stop-search')`);
await p.key('Escape', 'Escape', 27);
await sleep(200);
ok('closing the list stops it too', (await last('searchSessions')).query === '');

await p.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 600, deviceScaleFactor: 1, mobile: false });
await js(`location.hash=''`);
await open();
await p.type('tax');
await until(`document.querySelectorAll('.found-text').length===2`);
ok('nothing is cut in a small window', await js(`document.querySelector('.menu-sessions .menu-list').scrollWidth<=document.querySelector('.menu-sessions .menu-list').clientWidth`));
ok('the box shows what you type', await js(`document.querySelector('.menu-filter').clientWidth>150`));
await p.shot('small');
await p.finish();
