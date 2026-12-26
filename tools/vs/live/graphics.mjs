import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { script, sleep } from '../chat.mjs';
import { check } from '../setup.mjs';

const [settings] = globSync(`${process.env.LOCALAPPDATA.replaceAll('\\', '/')}/Microsoft/VisualStudio/18.0_*AgentSession/settings.json`);
const before = readFileSync(settings, 'utf8');
writeFileSync(settings, before.replace('{', '{\n  "environment.visualExperience.effects.hardwareAcceleration": "never",'));
process.on('exit', () => writeFileSync(settings, before));

await check('graphics check', { 'Note.txt': 'Hello\n' }, async ({ chat, session, ok }) => {
  await chat.run(`document.body.append(Object.assign(document.createElement('div'),{id:'paint',style:'position:fixed;inset:0;background:#ff00c8;z-index:9999'}))`);
  await sleep(1000);
  const seen = Number(script('seen', '-Color', '#ff00c8'));
  ok('the chat is on the screen without hardware graphics', seen > 5, seen);
  await chat.run(`document.getElementById('paint').remove()`);
  await session.ask('Answer with the word ready and use no tools.');
  ok('Claude answers', await chat.until(`/^ready/im.test(document.getElementById('content').innerText)`, 30));
});
