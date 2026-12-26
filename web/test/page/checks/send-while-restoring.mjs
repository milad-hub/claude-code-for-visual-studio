import { ok, start } from '../check.mjs';

const p = await start(700, 760, true, '#restore-slow');
const { js, until, log, say } = p;
const bubbles = () => js(`[...document.querySelectorAll('.bubble')].map((b)=>b.innerText.trim()).join('|')`);
ok('the session is being opened', await until(async () => (await log('history')).length === 1));
await say('one more thing');
ok('the message waits', (await log('send')).length === 0 && (await js(`document.querySelector('.queued-text')?.innerText`)) === 'one more thing');
ok('the old messages come first', await until(async () => (await bubbles()) === 'Fix the order total|one more thing'), await bubbles());
ok('then it is sent, once', (await log('send')).map((m) => m.text).join() === 'one more thing');
ok('nothing waits any more', !(await js(`!!document.querySelector('.queued')`)));
await p.shot('sent');
await p.finish();
