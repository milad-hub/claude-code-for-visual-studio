import { expect } from '../flow.mjs';

const link = '[@Order.cs:1-2]';

export const files = { 'Order.cs': '// VAT is 9 percent\npublic static class Order { }\n' };

export async function run({ place, restart, sessions: saved, step, studio, user }) {
  const question = place.real ? 'Which percentage do these lines name? Answer with the number only.' : 'Read these lines again.';
  const draft = `${link} ${question}`;
  const note = 'A thought for another session.';
  const kept = (text) => user.finds(`Object.entries(localStorage).some(([key,value])=>key.startsWith('draft:')&&value.includes(${JSON.stringify(text)}))`, `"${text}" is not kept.`);
  await step('say something to remember', async () => {
    await user.asks('Remember the word walrus. Answer with the two letters ok only.');
    await user.hears('ok');
    await user.waits();
  });
  await step('write a message with a file and do not send it', async () => {
    studio.select(place.path('Order.cs'), 1, 3);
    studio.command('EditorContextMenus.CodeWindow.ClaudeCode.AddtoChat');
    await user.has(`${link} `);
    await user.adds(question);
    await kept(question);
  });
  await step('start a new session and leave another message there', async () => {
    await user.click('#new');
    await user.has('');
    await user.types(note);
    await kept(note);
  });
  await step('make the text larger', async () => {
    await user.finds(`(localStorage.ratio=devicePixelRatio)>0`, 'There is no text size.');
    await user.presses('Ctrl+=');
    await user.finds(`devicePixelRatio>localStorage.ratio`, 'The text did not grow.');
  });
  const again = await restart();
  await step('the larger text is kept', async () => {
    await again.finds(`devicePixelRatio>localStorage.ratio`, 'The text is small again.');
    await again.presses('Ctrl+0');
    await again.finds(`devicePixelRatio===Number(localStorage.ratio)`, 'The text is not back to normal.');
  });
  await step('the new session still has its message', async () => {
    await again.has(note);
    await again.sees('with unsent text');
  });
  await step('continue the session', async () => {
    await again.click('#continue');
    await again.sees('Remember the word walrus.');
    await again.has(draft);
  });
  await step('send the message', async () => {
    await again.click('#input');
    await again.presses('Enter');
    if (place.real) await again.hears('9');
    else await again.sees('Lines 1 to 2 of Order.cs:1 are:');
    await again.waits();
  });
  await step('Claude still knows the start', async () => {
    await again.asks('Which word should you remember? Answer with that word only.');
    await again.hears('walrus');
    await again.waits();
  });
  await step('it is one session', async () => {
    const sessions = await saved();
    expect(sessions.length === 1, `${sessions.length} sessions were saved.`);
    const asked = sessions[0].filter((line) => line.type === 'user' && line.message.content.at(-1).type === 'text');
    expect(asked.length === 3, `The session has ${asked.length} questions and not three.`);
  });
  await step('the other message still waits in a new session', async () => {
    await again.click('#new');
    await again.has(note);
  });
  await step('Up brings back the last question there, Down the message', async () => {
    await again.click('#input');
    await again.presses('Home');
    await again.presses('ArrowUp');
    await again.has('Which word should you remember? Answer with that word only.');
    await again.presses('ArrowUp');
    await again.has(draft);
    await again.presses('ArrowDown');
    await again.presses('ArrowDown');
    await again.has(note);
  });
}
