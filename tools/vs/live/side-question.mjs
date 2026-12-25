import { readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { check } from '../setup.mjs';

await check('side question check', {}, async ({ chat, session, ok }) => {
  const { run, until, say } = chat;
  const panel = () => run(`document.querySelector('.aside-panel').innerText`);
  const answered = (word) => until(`/${word}/i.test(document.querySelector('.aside-answer.md')?.innerText)`, 30);
  const busy = () => run(`document.getElementById('send').ariaLabel==='Stop'`);

  await say('/btw What is 20 + 3? Answer with the number.');
  ok('it works in a new chat', await answered('23'), await panel());
  await session.ask('My cat is called Biscuit. Answer with ok.');
  await session.send('Write 40 short sentences about trees. Use no tools.');
  ok('Claude writes', await until(`__live.some((m)=>m.event?.type==='stream_event'&&m.event.event.delta?.text)`, 30));
  await say('/btw What is my cat called? One word.');
  const during = await busy();
  ok('the answer comes while Claude writes', (await answered('Biscuit')) && during && (await busy()), await panel());
  ok('nothing is queued', await run(`!document.querySelector('.queued')`));
  const reply = await session.answer(90);
  ok('the reply goes on to its end', reply.done && !/Biscuit/.test(reply.text), reply.text);

  const projects = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects');
  const id = session.made.at(-1);
  const folder = readdirSync(projects).find((name) => readdirSync(join(projects, name)).includes(`${id}.jsonl`));
  const saved = readFileSync(join(projects, folder, `${id}.jsonl`), 'utf8');
  ok('the saved session has the messages but not the side questions', saved.includes('about trees') && !saved.includes('What is my cat called') && !saved.includes('20 + 3'));
});
