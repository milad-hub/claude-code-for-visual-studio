import { join } from 'node:path';
import { connect, script, sleep } from '../chat.mjs';
import { check } from '../setup.mjs';

await check('editor area check', { 'Order.cs': 'public static class Order\n{\n    public const int Walrus = 4711;\n}\n' }, async ({ chat, session, ok, place }) => {
  const { run, until, say } = chat;
  const tip = () => run(`document.getElementById('place').dataset.tip`);
  const width = () => run(`innerWidth`);
  const file = join(place, 'Order.cs');
  const shared = () => run(`document.getElementById('active').hidden?'':document.getElementById('active').innerText.trim()`);

  script('code', '-File', file, '-From', '3', '-To', '4');
  ok('the selection is known', await until(`/1 line|2 lines/.test(document.getElementById('active').innerText)`, 10), await shared());
  const side = await width();
  try {
    await run(`window.__same=true;document.getElementById('place').click()`);
    ok('the chat moves to the editor area', await until(`document.getElementById('place').dataset.tip==='Move back to the side'`, 10), await tip());
    await sleep(1000);
    ok('it is wider and still the same chat', (await width()) > side && (await run(`__same`)), [side, await width()]);
    ok('the message box has the focus', await until(`document.hasFocus()&&document.activeElement.id==='input'`, 5));
    ok('the file and selection stay known', /1 line|2 lines/.test(await shared()), await shared());

    await session.send('Change Walrus in Order.cs from 4711 to 4712 with the Edit tool. Change nothing else.');
    ok('an edit asks in its card', await until(`!!document.querySelector('.card .open-diff')`, 90));
    await sleep(1500);
    ok('no diff covers the chat', !/ClaudeCodeForVisualStudio/.test(script('code', '-Documents')) && (await run(`document.visibilityState==='visible'`)));
    await run(`document.querySelector('.card .open-diff').click()`);
    await sleep(2500);
    ok('a click opens the diff', /ClaudeCodeForVisualStudio/.test(script('code', '-Documents')), script('code', '-Documents'));
    await run(`[...document.querySelectorAll('.card .choice')].at(-1).click()`);
    await until(`document.getElementById('send').ariaLabel!=='Stop'`, 60);
    ok('after the answer the chat is in front again', !/ClaudeCodeForVisualStudio/.test(script('code', '-Documents')) && (await until(`document.visibilityState==='visible'`, 10)));

    const before = chat.count;
    script('command', '-Command', 'View.NewClaudeCodeChat');
    let second;
    for (let i = 0; i < 20 && !second; i++) {
      await sleep(1000);
      const found = await connect().catch(() => null);
      if (found?.count > before) for (let n = 0; n < found.count && !second; n++) {
        const one = await connect(n);
        if (!(await one.run(`!!window.__same`))) second = one;
        else one.close();
      }
      found?.close();
    }
    ok('a new chat opens there too', second && (await second.until(`document.getElementById('place').dataset.tip==='Move back to the side'`, 15)), before);
    await second?.run(`document.getElementById('place').click()`);
    ok('and can go to the side alone', second && (await second.until(`document.getElementById('place').dataset.tip==='Open in the editor area'`, 10)) && (await tip()) === 'Move back to the side', await tip());
    second?.close();
    await run(`document.getElementById('place').click()`);
    ok('the chat moves back', await until(`document.getElementById('place').dataset.tip==='Open in the editor area'`, 10), await tip());
    await say('/btw Answer with ok.');
    ok('and still works', await until(`!!document.querySelector('.aside-answer.md')`, 30));
  } finally {
    if (/^Move back/.test(await tip())) await run(`document.getElementById('place').click()`);
    await sleep(500);
  }
});
