import { expect } from '../flow.mjs';

const link = '[@Pasted text, 121 lines]';
const rows = Array.from({ length: 120 }, (_, i) => `row ${i + 1} @"Order.cs"`);
const text = [...rows, 'the last word is walrus'].join('\n');

export const files = { 'Order.cs': 'class Order { }\n' };

export async function run({ restart, sessions, step, user }) {
  await step('a long text becomes a chip', async () => {
    await user.types('What is the last word of ');
    await user.pastes(text);
    await user.has(`What is the last word of ${link} `);
    await user.finds(`Object.entries(localStorage).some(([key,value])=>key.startsWith('draft:')&&value.includes('walrus'))`, 'The text is not kept.');
  });
  const again = await restart();
  await step('it is still there after a restart', () => again.has(`What is the last word of ${link} `));
  await step('Claude gets all of it', async () => {
    await again.click('#input');
    await again.presses('Enter');
    await again.hears('walrus');
    await again.waits();
  });
  await step('the session has the text and no file from it', async () => {
    const [{ message }] = (await sessions())[0].filter((line) => line.type === 'user');
    expect(message.content[0].text.includes(text), 'The text is not whole.');
    expect(!message.content.at(-1).text.includes('Order.cs'), message.content.at(-1).text);
  });
  await step('the session opened again still shows it', async () => {
    await again.click('#new');
    await again.has('');
    await again.click('#history');
    await again.click('.menu-sessions .menu-row');
    await again.click(link);
    await again.finds(`document.querySelector('.pasted-text')?.innerText.endsWith('walrus')`, 'The text does not open.');
  });
}
