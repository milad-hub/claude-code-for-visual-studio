import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, startStudio } from '../setup.mjs';

const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

await check('restart check', {}, async ({ chat, session, ok, open, place }) => {
  const picture = join(place, 'dot.png');
  writeFileSync(picture, Buffer.from(pixel, 'base64'));
  await session.ask('Answer with the word ready and use no tools.');
  const id = await chat.run(`Object.entries(localStorage).find(([key])=>key.startsWith('last:'))?.[1]??''`);
  ok('the open session is remembered', id, id);
  await chat.run(`chrome.webview.dispatchEvent(new MessageEvent('message',{data:{kind:'attached',files:[{name:'dot.png',path:${JSON.stringify(picture)},mediaType:'image/png',data:'${pixel}'}]}}))`);
  await chat.run(`(()=>{const i=document.getElementById('input');i.value+='not sent yet';i.dispatchEvent(new Event('input'))})()`);
  const typed = await chat.run(`document.getElementById('input').value`);
  ok('a picture is attached', typed.includes('[@dot.png]'), typed);
  ok('the text is kept while typing', await chat.until(`Object.entries(localStorage).some(([key,value])=>key.startsWith('draft:')&&value.includes('not sent yet'))`, 5));
  chat.close();
  startStudio();
  const again = await open();
  ok('the unsent text is back after a restart', await again.until(`document.getElementById('input').value===${JSON.stringify(typed)}`, 10), await again.run(`document.getElementById('input').value`));
  const resumed = await again.run(`document.getElementById('welcome').hidden`);
  if (resumed) console.log('     Visual Studio opened the session itself');
  else {
    ok('the last session is offered', await again.until(`!document.getElementById('continue').hidden`, 15), await again.run(`document.getElementById('continue').innerText`));
    await again.run(`document.getElementById('continue').click()`);
    ok('one click opens it', await again.until(`document.getElementById('welcome').hidden&&/^ready/im.test(document.body.innerText)`, 20));
  }
  await again.run(`(()=>{const i=document.getElementById('input');i.value='';i.dispatchEvent(new Event('input'))})()`);
  ok('emptied text is removed', await again.until(`!Object.keys(localStorage).some((key)=>key.startsWith('draft:')&&key.includes('claude-code-for-visual-studio'))`, 5));
});
