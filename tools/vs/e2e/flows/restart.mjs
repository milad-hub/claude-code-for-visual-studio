import { expect } from '../flow.mjs';

const link = '[@Order.cs:1-2]';
const draft = `${link} Read these lines again.`;

export const files = { 'Order.cs': '// VAT is 9 percent\npublic static class Order { }\n' };

export async function run({ place, restart, step, studio, user }) {
  await step('say something to remember', async () => {
    await user.asks('Remember the word walrus. Answer ok.');
    await user.hears('ok');
    await user.waits();
  });
  await step('write a message with a file and do not send it', async () => {
    studio.select(place.path('Order.cs'), 1, 3);
    studio.command('EditorContextMenus.CodeWindow.ClaudeCode.AddtoChat');
    await user.has(`${link} `);
    await user.adds('Read these lines again.');
    await user.finds(`Object.entries(localStorage).some(([key,value])=>key.startsWith('draft:')&&value.includes('Read these lines again.'))`, 'The text is not kept.');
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
    await again.sees('Lines 1 to 2 of Order.cs:1 are:');
    await again.waits();
  });
  await step('Claude still knows the start', async () => {
    await again.asks('Which word should you remember? Answer with that word only.');
    await again.hears('walrus');
  });
  await step('it is one session', () => {
    const sessions = place.sessions();
    expect(sessions.length === 1, `${sessions.length} sessions were saved.`);
    expect(sessions[0].filter((line) => line.type === 'user').length === 4, 'The session has not three questions and one tool result.');
  });
}
