import { open, sleep } from './browser.mjs';
const r = []; const ok = (n, v, x = '') => { r.push(!!v); console.log(v ? 'ok  ' : 'FAIL', n, v ? '' : x); };
const p = await open(620, 700, false); const js = (s) => p.run(s);
for (let t = 0; t < 80; t++) { if (await js(`!document.getElementById('input').disabled&&!!window.demoHost`).catch(() => false)) break; await sleep(100); }
const event = (e) => js(`demoHost.emit({kind:'cli',run:1,event:${JSON.stringify(e)}})`);
const ask = async (id, input, source = 'sdk') => { await event({ type: 'control_request', request_id: id, request: { subtype: 'can_use_tool', tool_name: 'mcp__visual-studio__get_debug_values', input, mcp_server: { name: 'visual-studio', source }, permission_suggestions: [{ type: 'addRules', behavior: 'allow', destination: 'localSettings', rules: [{ toolName: 'mcp__visual-studio__get_debug_values' }] }] } }); await sleep(550); };
const card = () => js(`document.querySelector('.card')?.innerText??''`);
const labels = () => js(`[...document.querySelectorAll('.choice')].map(c=>c.querySelector('span').innerText).join()`);
const answer = () => js(`JSON.stringify(demoHost.log.findLast(x=>x.kind==='answer')??null)`).then(JSON.parse);
await ask('own-1', { function: 'Shop.Total(Order, <b>int</b>)', place: 'Shop\\Tax.cs(26)' });
ok('the card names the frame', /variables of Shop\.Total\(Order, <b>int<\/b>\)\?/.test(await card()) && (await card()).includes('Shop\\Tax.cs(26)'), await card()); await p.shot('s50-values');
ok('it says what is hidden', /password, token, key or secret/.test(await card()));
ok('there is no "always"', (await labels()) === 'Yes, this time,No', await labels());
await js(`document.querySelector('.choice').click()`); await sleep(200);
ok('yes', (await answer())?.id === 'own-1' && (await answer()).allow === true && !(await answer()).always && (await card()) === '');
await ask('own-2', { function: 'Main()', place: '' }); await p.key('Escape', 'Escape', 27); await sleep(200); ok('Esc is a no', (await answer()).id === 'own-2' && (await answer()).allow === false);
await ask('other', { function: 'Main()' }, 'user'); ok('another server cannot use this card', !/Let Claude read the variables/.test(await card()), await card()); await p.key('Escape', 'Escape', 27); await sleep(200);
await ask('own-3', { function: 'Main()' }); await event({ type: 'control_cancel_request', request_id: 'own-3' }); await sleep(150); ok('a withdrawn question disappears', (await card()) === '');
console.log(`${r.filter(Boolean).length}/${r.length} errors ${await js('__errors.length')} ${await js('__errors.join()')}`); process.exit(r.every(Boolean) && !(await js('__errors.length')) ? 0 : 1);
