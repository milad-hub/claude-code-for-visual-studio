import { expect } from '../flow.mjs';

const link = '[@Order.cs:1-2]';

export const files = { 'Order.cs': '// VAT is 9 percent\npublic static class Order { }\n' };

export async function run({ place, restart, sessions: saved, step, studio, user }) {
  const question = place.real ? 'Which percentage do these lines name? Answer with the number only.' : 'Read these lines again.';
  const draft = `${link} ${question}`;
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
    await user.finds(`Object.entries(localStorage).some(([key,value])=>key.startsWith('draft:')&&value.includes(${JSON.stringify(question)}))`, 'The text is not kept.');
  });
  const again = await restart();
  await step('the message is still there', () => again.has(draft));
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
  });
  await step('it is one session', async () => {
    const sessions = await saved();
    expect(sessions.length === 1, `${sessions.length} sessions were saved.`);
    const asked = sessions[0].filter((line) => line.type === 'user' && line.message.content.at(-1).type === 'text');
    expect(asked.length === 3, `The session has ${asked.length} questions and not three.`);
  });
}
