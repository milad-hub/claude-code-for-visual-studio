import { check } from '../setup.mjs';

await check('find check', {}, async ({ chat, session, ok }) => {
  const { run, send } = chat;
  const key = async (name, code, number, modifiers = 0) => {
    for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: name, code, windowsVirtualKeyCode: number, modifiers });
  };
  const count = () => run(`document.querySelector('.find-count').textContent`);
  const search = (text) => run(`(()=>{const i=document.querySelector('#find input');i.value=${JSON.stringify(text)};i.dispatchEvent(new Event('input'))})()`);
  await session.ask('Answer with exactly this, and use no tools: alpha beta **gamma** alpha');
  await key('f', 'KeyF', 70, 2);
  ok('Ctrl+F opens the bar of the chat', await run(`!document.getElementById('find').hidden&&document.activeElement.closest('#find')!==null`));
  await search('ALPHA');
  ok('it finds the question and the answer', /of [34]$/.test(await count()), await count());
  await search('beta gamma alpha');
  ok('also across bold text', /of 1$/.test(await count()), await count());
  ok('the match is marked', await run(`[...CSS.highlights.get('found-now')].map(String).join()==='beta gamma alpha'`));
  await key('Escape', 'Escape', 27);
  ok('Esc goes back to the message box', await run(`document.getElementById('find').hidden&&document.activeElement.id==='input'`));
});
