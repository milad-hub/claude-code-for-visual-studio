import { expect } from '../flow.mjs';
import { until } from '../studio.mjs';

const order = 'public static class Order\r\n{\r\n    public static int Total(int price) => price * 2;\r\n}\r\n';
const other = 'public static class Other;\r\n';

export const files = { 'src/Order.cs': order, 'src/Other.cs': other, 'one/Same.cs': other, 'two/Same.cs': other };

export async function run({ place, step, studio, user }) {
  const links = `[...[...document.querySelectorAll('.answer')].at(-1).querySelectorAll('a')].map((el)=>el.innerText).join()`;
  await step('only a path of one file becomes a link', async () => {
    await user.asks('Where is the total?');
    await user.waits();
    await user.finds(`${links}==='src/Order.cs:3,Other.cs'`, 'The links are wrong.');
  });
  await step('a click opens the file at the line', async () => {
    await user.click('src/Order.cs:3');
    await until(() => /^3-3 .* Order\.cs$/.test(studio.selection()), 'Line 3 of Order.cs is not selected.');
  });
  await step('Insert puts the code at the cursor, and saves nothing', async () => {
    studio.select(place.path('src/Order.cs'), 2, 2);
    await user.finds(`document.querySelector('.insert-code').dataset.tip==='Insert at the cursor in Order.cs'`, 'The button does not name the file.');
    await user.click('.insert-code');
    await until(() => studio.text() === order.replace('{', '// one\r\n// two{'), 'The code is not at the cursor.');
    expect(place.read('src/Order.cs') === order, 'The file was saved.');
  });
  await step('one Undo takes all of it back', async () => {
    studio.command('Edit.Undo');
    await until(() => studio.text() === order, 'The code is not gone.');
  });
  await step('Insert shows the file again when the chat covers it', async () => {
    await user.click('Open in the editor area');
    await user.finds(`document.querySelector('[aria-label="Move back to the side"]')`, 'The chat did not move.');
    await user.click('.insert-code');
    await until(() => studio.text() === order.replace('{', '// one\r\n// two{'), 'The code is not at the cursor.');
    studio.command('Edit.Undo');
    await until(() => studio.text() === order, 'The code is not gone.');
  });
  await step('without an open file the button is off', async () => {
    studio.command('File.Close');
    await user.finds(`document.querySelector('.insert-code').ariaDisabled==='true'`, 'The button is still on.');
  });
}
