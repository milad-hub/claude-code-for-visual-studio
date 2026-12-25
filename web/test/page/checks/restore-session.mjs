import { ok, start } from '../check.mjs';
const p = await start(700, 760, true, '#restore'); const { js, until, log } = p; ok('the conversation is back', await until(() => js(`document.querySelectorAll('.turn').length>0`)));
const starts = await log('start'); ok('the open session is started again, once', starts.length === 1 && !!starts[0].resume && starts[0].reopened === true, JSON.stringify(starts));
ok('its history is asked for', (await log('history'))[0]?.id === starts[0].resume);
ok('its title is back', await until(async () => !['', 'New session'].includes(await js(`document.getElementById('title').textContent`))), await js(`document.getElementById('title').textContent`));
ok('other sessions are listed', (await log('listSessions')).length === 1);
await p.shot('restored');
await p.finish();
