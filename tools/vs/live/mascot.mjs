import { check } from '../setup.mjs';

await check('mascot check', { 'Note.txt': 'Hello\n' }, async ({ chat, ok }) => {
  const { run } = chat;
  const place = `document.getElementById('perch')`;
  ok('Windows shows animations', !(await run(`matchMedia('(prefers-reduced-motion: reduce)').matches`)));
  await chat.until(`!${place}.hidden`, 20);
  for (const name of ['arrive', 'jetpack', 'christmas', 'hanukkah', 'yalda', 'server', 'puppy', 'garden']) {
    await run(`${place}.dispatchEvent(new CustomEvent('act',{detail:'${name}'}))`);
    const seen = JSON.parse(await run(`JSON.stringify([${place}.dataset.act,${place}.getAnimations({subtree:true}).filter((a)=>a.id==='act').length])`));
    ok(`${name} plays`, seen[0] === name && seen[1] > 4, seen.join());
  }
  await new Promise((resolve) => setTimeout(resolve, 11_600));
  ok('it stands clean afterwards', (await run(`${place}.querySelectorAll('.mascot-prop').length`)) === 0);
});
