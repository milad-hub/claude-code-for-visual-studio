import { expect } from '../flow.mjs';

const before = '\uFEFFpublic static class Order   \r\n{\r\n    public const int Price = 3;\r\n}\r\n';

export const files = { 'Order.cs': before };

export async function run({ place, step, studio, user }) {
  const question = `Change Price from 3 to 4 in ${place.named('Order.cs')}.`;
  await step('ask for a change', async () => {
    await user.asks(question);
    await user.sees('Make this edit to Order.cs?');
  });
  await step('look at it in the diff', async () => {
    await user.click('.open-diff');
    await studio.proposes('Price = 4');
  });
  await step('say no', async () => {
    await user.click('No');
    await user.waits();
    expect(place.read('Order.cs') === before, 'The file was changed after a No.');
  });
  await step('ask again and say yes', async () => {
    await user.asks(question);
    await user.sees('Make this edit to Order.cs?');
    expect(place.read('Order.cs') === before, 'The file was changed before the Yes.');
    await user.click('Yes');
    await user.hears('Price is now 4.');
  });
  await step('only the price is different, byte for byte', () => {
    expect(place.read('Order.cs') === before.replace('Price = 3', 'Price = 4'), JSON.stringify(place.read('Order.cs')));
  });
}
