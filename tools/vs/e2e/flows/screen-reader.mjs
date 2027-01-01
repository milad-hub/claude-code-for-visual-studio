import { expect } from '../flow.mjs';
import { files as order } from './edit.mjs';

export const files = order;

export async function run({ step, studio, user }) {
  let reader;
  await step('listen like a screen reader', async () => {
    reader = await studio.listen();
  });
  await step('every control has a name', () => {
    const found = studio.readPage();
    expect(found.includes('edit: Message') && found.includes('button: Session history'), found.join());
    expect(!found.some((line) => /: *$/.test(line)), found.join());
  });
  await step('the approval is said and reached with the keyboard', async () => {
    await user.asks('Change Price from 3 to 4 in Order.cs.');
    await user.sees('Make this edit to Order.cs?');
    await reader.hears(/^focus alert dialog: Make this edit to Order\.cs\?/m);
    await reader.hears(/^live .*Claude is working\./m);
    for (let i = 0; i < 3; i++) await user.presses('Tab');
    await reader.hears(/^focus button: 1 Yes/m);
    await user.presses('Enter');
  });
  await step('the reply is said', () => reader.hears(/^live .*Claude is done\. Price is now 4\./m));
  await step('a question is said', async () => {
    await user.asks('Ask me what to drink.');
    await reader.hears(/^live alert dialog: Question: Tea or coffee\? .*1 Tea/m);
    await reader.hears(/^focus radio button: 1 Tea/m);
  });
  await step('every message has a heading', () => {
    const found = studio.readPage();
    expect(found.includes('heading: You: Change Price from 3 to 4 in Order.cs.') && found.includes('heading: You: Ask me what to drink.'), found.join());
  });
}
