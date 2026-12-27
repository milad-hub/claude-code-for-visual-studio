import { expect } from '../flow.mjs';
import { until } from '../studio.mjs';

const link = '[@Order.cs:1-4]';

export const files = { 'Order.cs': 'public static class Order\n{\n    public static int Total(int price) => price * 2;\n}\n' };

export async function run({ place, sessions, step, studio, user }) {
  const question = place.real ? `Answer with these lines in a code block and then with the link [Order.cs:1](${place.named('Order.cs')}#L1).` : 'Read these lines again.';
  await step('add code that is not saved yet to the chat', async () => {
    studio.typeAbove(place.path('Order.cs'), '// VAT is 9 percent\n');
    studio.select(place.path('Order.cs'), 1, 5);
    studio.command('EditorContextMenus.CodeWindow.ClaudeCode.AddtoChat');
    await user.has(`${link} `);
    expect(place.read('Order.cs').startsWith('// VAT is 9 percent'), 'Claude would read the file without the new line.');
  });
  await step('send it with a question', async () => {
    await user.adds(question);
    await user.presses('Enter');
    await user.sees(`${link} ${question}`);
    await user.finds(`[...document.querySelectorAll('.answer a')].some((el)=>el.innerText.trim()==='Order.cs:1')`, 'The answer has no link.');
    await user.waits();
  });
  await step('Claude has read the new line', () => user.finds(`[...document.querySelectorAll('.answer')].at(-1).innerText.includes('// VAT is 9 percent')`, 'The answer does not have the line.'));
  await step('a click on the link selects the lines', async () => {
    studio.select(place.path('Order.cs'), 5, 5);
    await user.click(link);
    await until(() => studio.selection().startsWith('1-4 '), 'The lines are not selected.');
  });
  await step('a click on the link in the answer goes to the line', async () => {
    studio.select(place.path('Order.cs'), 5, 5);
    await user.click('Order.cs:1');
    await until(() => studio.selection().startsWith('1-1 '), 'The line is not selected.');
  });
  await step('the session names the lines', async () => {
    const [{ message }] = (await sessions())[0].filter((line) => line.type === 'user');
    expect(message.content.at(-1).text.includes('Order.cs#L1-4"'), message.content.at(-1).text);
  });
}
