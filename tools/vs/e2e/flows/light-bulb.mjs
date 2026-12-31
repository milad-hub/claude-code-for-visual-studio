import { expect } from '../flow.mjs';
import { until } from '../studio.mjs';

const name = 'Fix with Claude Code';
const broken = 'public static class Order\n{\n    public static int Total(int price) => price * taxRate;\n}\n';

export const files = {
  'Order.cs': broken,
  'prices.xml': '<prices>\n  <tea>2</tea>\n  <coffee>3</cofee>\n</prices>\n',
};

export async function run({ place, step, studio, user }) {
  const offers = (file, line) => {
    for (const at of [2, line]) studio.select(place.path(file), at, at);
    return studio.bulb();
  };
  await step('an error in C#', () => until(() => offers('Order.cs', 3).includes(name), 'The light bulb does not have it.', 60));
  await step('after the fixes of Visual Studio', () => {
    const found = offers('Order.cs', 3);
    expect(found.indexOf("Generate variable 'taxRate'") < found.indexOf(name) && found[0] !== name, `The order is ${found}.`);
  });
  await step('not on a line without an error', () => {
    const found = offers('Order.cs', 1);
    expect(found.length > 0 && !found.includes(name), `It has: ${found}.`);
  });
  await step('Claude gets the error and fixes it', async () => {
    offers('Order.cs', 3);
    studio.pickFromBulb(name);
    await user.sees(`Fix this error: error CS0103: The name 'taxRate' does not exist in the current context`);
    await user.sees('Make this edit to Order.cs?');
    await user.click('Yes');
    await user.hears('taxRate is gone.');
    expect(place.read('Order.cs') === broken.replace('taxRate', '2'), place.read('Order.cs'));
  });
  await step('then the entry is gone', () => until(() => !offers('Order.cs', 3).includes(name), 'It is still there.', 30));
  await step('an error in another language', async () => {
    await until(() => offers('prices.xml', 3).includes(name), 'The light bulb does not have it.', 60);
    studio.pickFromBulb(name);
    await user.hears('Line 3 of prices.xml ends the wrong element.');
  });
}
