import { expect } from '../flow.mjs';

const before = '\uFEFFpublic static class Sample\r\n{\r\n    public const int Price = 3;\r\n}\r\n';
const names = ['Order.cs', 'Moved.cs', 'Unsaved.cs'];

export const files = Object.fromEntries(names.map((name) => [name, before]));

export async function run({ place, step, studio, user }) {
  const change = async (name) => {
    await user.asks(`Change Price from 3 to 4 in ${name}.`);
    await user.sees(`Make this edit to ${name}?`);
    await studio.proposes('Price = 4');
    studio.typeInDiff('Price = 4', 'Price = 42');
    await user.sees('You changed this edit in the editor.');
  };
  const refuse = async () => {
    await user.click('No');
    await user.waits();
  };

  await step('type another price in the diff', () => change('Order.cs'));
  await step('yes writes the typed price', async () => {
    await user.click('Yes');
    await user.hears('Price is now 42.');
    expect(place.read('Order.cs') === before.replace('Price = 3', 'Price = 42'), JSON.stringify(place.read('Order.cs')));
  });

  const moved = before.replace('Sample', 'Other');
  await step('a file that changed on disk is not overwritten', async () => {
    await change('Moved.cs');
    place.write('Moved.cs', moved);
    await user.click('Yes');
    await user.sees('changed after this proposal');
    expect(place.read('Moved.cs') === moved, JSON.stringify(place.read('Moved.cs')));
  });
  await step('no ends it', async () => {
    await refuse();
    expect(place.read('Moved.cs') === moved, JSON.stringify(place.read('Moved.cs')));
  });

  await step('unsaved text in the editor is not lost', async () => {
    await change('Unsaved.cs');
    studio.typeAbove(place.path('Unsaved.cs'), '// not saved\r\n');
    await user.click('Yes');
    await user.sees('unsaved changes in the editor');
    expect(place.read('Unsaved.cs') === before, JSON.stringify(place.read('Unsaved.cs')));
    expect(studio.selection().includes('saved=False'), 'The editor lost the unsaved text.');
    await refuse();
  });
}
