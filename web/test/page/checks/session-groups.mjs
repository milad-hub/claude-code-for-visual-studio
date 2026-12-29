import { ok, sleep, start } from '../check.mjs';
const p = await start(1000, 860);
const { js, log } = p;
await sleep(500);
const panel = '#panel-place .menu';
const list = () => js(`[...document.querySelectorAll('${panel}-group')].map((g)=>g.querySelector('.menu-title').innerText+': '+[...g.querySelectorAll('.menu-label')].map((e)=>e.innerText).join(', ')).join(' | ')`);
const popup = () => js(`[...document.querySelectorAll('.popup-row')].map((e)=>e.innerText.trim()).join('|')`);
const press = async (text, button = 'left', modifiers = 0) => {
  const [x, y] = JSON.parse(await js(`(()=>{const b=[...document.querySelectorAll('${panel}-row,${panel}-title')].find((e)=>e.innerText.includes(${JSON.stringify(text)})).getBoundingClientRect();return JSON.stringify([b.x+60,b.y+b.height/2])})()`));
  for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x, y, button, modifiers, clickCount: 1 });
  await sleep(200);
};
const key = async (name, code, modifiers = 0) => {
  await p.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: name, code: name, windowsVirtualKeyCode: code, modifiers });
  await sleep(150);
};
const pick = async (text) => {
  await js(`[...document.querySelectorAll('.popup-row')].find((e)=>e.innerText.trim().startsWith(${JSON.stringify(text)})).click()`);
  await sleep(200);
};
const name = async (text) => {
  await js(`document.querySelector('.dialog-input').select()`);
  await p.type(text);
  await key('Enter', 13);
  await sleep(150);
};
const tool = async (id) => {
  await js(`document.querySelector('.menu-tools [data-key=${id}]').click()`);
  await sleep(200);
};
const only = async (label) => {
  await tool('filter');
  await pick(label);
};

await js(`document.getElementById('history').click()`);
await sleep(300);
const before = await list();
await press('Faster', 'left', 2);
await press('Upgrade', 'left', 2);
ok('Ctrl-click marks several and opens none', (await js(`document.querySelectorAll('.menu-row.marked[aria-checked=true]').length`)) === 2);
await p.shot('marked');
await press('Upgrade', 'right');
ok('the menu of several is about groups', (await popup()) === 'New Group…', await popup());
await pick('New Group…');
await name('Speed');
ok('both are in the new group', (await list()).startsWith('Speed: Faster product search, Upgrade the build | '), await list());
ok('the marks are gone', (await js(`document.querySelectorAll('.marked').length`)) === 0);

await press('Remove old', 'right');
await pick('Group…');
ok('one session can join a known group', (await popup()) === 'Speed|New Group…', await popup());
await pick('Speed');
await press('Upgrade', 'right');
await pick('Pin');
ok('a pinned session is first in its group', (await list()).startsWith('Speed: Upgrade the build, Faster product search, Remove old styles'), await list());
await press('Upgrade', 'right');
await pick('Group…');
ok('its group has a tick', await js(`document.querySelector('.popup-row[aria-checked=true]').innerText.trim()==='Speed'`));
await p.shot('choose');
await pick('Remove from Group');
ok('a pinned session without a group is under Pinned', (await list()).startsWith('Pinned: Upgrade the build | Speed: '), await list());
await press('Upgrade', 'right');
await pick('Unpin');

await press('Speed', 'right');
ok('the menu of a group', (await popup()) === 'Rename Group…|Delete Group, Keep Sessions', await popup());
await pick('Rename Group…');
await name('Quick wins');
ok('the group has the new name', /(^|\| )Quick wins: Faster product search, Remove old styles/.test(await list()), await list());
await p.reload();
await sleep(500);
await js(`document.getElementById('history').click()`);
await sleep(300);
ok('groups stay after a new start', (await list()).startsWith('Quick wins: '), await list());

await tool('clear');
ok('the bulk delete says that a group protects nothing', await js(`document.querySelector('.dialog').innerText.includes('A group does not protect its sessions.')`), await js(`document.querySelector('.dialog').innerText`));
await js(`[...document.querySelectorAll('.dialog-buttons button')].find((e)=>e.innerText==='Cancel').click()`);
await sleep(200);

const ids = await js(`JSON.stringify(Object.fromEntries(JSON.parse(localStorage.getItem('session-groups')).flatMap((g)=>g.ids).map((id,i)=>[id,['needs','working'][i]])))`);
await js(`demoHost.emit({kind:'chatStates',states:${ids}})`);
await sleep(200);
ok('a row says what its chat does', await js(`[...document.querySelectorAll('${panel}-row [role=img]')].map((e)=>e.ariaLabel).sort().join()==='Claude is working,Claude needs you'`));
await p.shot('states');
await only('Needs you');
ok('only the one that needs you', (await list()) === 'Quick wins: Faster product search', await list());
ok('the filter is lit', await js(`document.querySelector('[data-key=filter]').classList.contains('active')`));
await p.shot('filter');
await tool('clear');
ok('the bulk delete does not follow the filter', await js(`/Delete [2-9] sessions\\?/.test(document.querySelector('.dialog').innerText)`), await js(`document.querySelector('.dialog').innerText`));
await js(`document.querySelector('.dialog-close').click()`);
await sleep(200);
await js(`demoHost.emit({kind:'chatStates',states:{}})`);
await sleep(200);
ok('the list follows the chats', (await list()) === '' && (await js(`document.querySelector('.menu-empty').innerText`)) === 'No sessions to show', await list());
await tool('archive');
ok('no filter in the archive', await js(`document.querySelector('[data-key=filter]').offsetWidth===0`));
await tool('archive');
await only('All sessions');

await js(`document.querySelector('.menu-title:is(button)').focus()`);
await key('Enter', 13);
await p.send('Input.dispatchKeyEvent', { type: 'char', text: '\r' });
await sleep(150);
ok('a group opens its menu with the keyboard', (await popup()).startsWith('Rename Group…'), await popup());
await pick('Delete Group');
ok('the sessions of a deleted group stay', (await list()) === before, await list());
await js(`document.querySelector('.menu-filter').focus()`);
await key('ArrowDown', 40);
await key(' ', 32, 2);
ok('Ctrl+Space marks a row', (await js(`document.querySelectorAll('.marked').length`)) === 1);
ok('nothing was sent for all this', !(await log('sessionAction')).length);
await p.finish();
