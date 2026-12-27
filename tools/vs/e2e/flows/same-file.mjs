import { expect } from '../flow.mjs';

const first = 'Change Price from 3 to 4 in Order.cs.';
const warning = `“${first}” is changing this file too.`;

export const files = { 'Order.cs': 'public static class Order\n{\n    public const int Price = 3;\n    public const int Count = 7;\n    public const int Tax = 9;\n}\n' };

export async function run({ another, place, step, studio, user }) {
  let second;
  const asked = (chat) => chat.sees('Make this edit to Order.cs?');
  const warns = (chat) => chat.finds(`document.querySelector('.card-warning')?.textContent===${JSON.stringify(warning)}`, 'The card has no warning.');
  await step('one chat waits with a change', async () => {
    await user.asks(first);
    await asked(user);
    await user.finds(`!document.querySelector('.card-warning')`, 'The first chat has a warning.');
  });
  await step('the card of the second chat names the first one', async () => {
    second = await another();
    await second.asks('Change Count from 7 to 8 in Order.cs.');
    await asked(second);
    await warns(second);
    await second.click('Yes');
    await second.hears('Count is now 8.');
    await second.waits();
  });
  await step('no warning when the first chat is done', async () => {
    studio.showTab(0);
    await user.click('Yes');
    await user.hears('Price is now 4.');
    await user.waits();
    studio.showTab(1);
    await second.asks('Change Count from 8 to 7 in Order.cs.');
    await asked(second);
    await second.finds(`!document.querySelector('.card-warning')`, 'The card still has a warning.');
    await second.click('Yes, allow all edits and deletes this session');
    await second.hears('Count is now 7.');
    await second.waits();
  });
  await step('an edit without a question leaves a note', async () => {
    studio.showTab(0);
    await user.asks('Change Tax from 9 to 5 in Order.cs.');
    await asked(user);
    studio.showTab(1);
    await second.asks('Change Count from 7 to 6 in Order.cs.');
    await second.hears('Count is now 6.');
    await second.sees(`“${first}” is changing Order.cs too.`);
  });
  await step('every change is in the file', async () => {
    studio.showTab(0);
    await user.click('Yes');
    await user.hears('Tax is now 5.');
    await user.waits();
    expect(/Price = 4;[^]*Count = 6;[^]*Tax = 5;/.test(place.read('Order.cs')), place.read('Order.cs'));
  });
}
