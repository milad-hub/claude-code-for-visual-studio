import { expect } from '../flow.mjs';

const prices = '\uFEFFpublic static class Prices\r\n{\r\n    public const int Tea = 1;\r\n    public const int Bag = 2;\r\n    public const int Cup = 3;\r\n    public const int Pot = 4;\r\n    public const int Jar = 5;\r\n}\r\n';
const left = prices.replace('Tea = 1;', 'Tea = 10;');
const rate = 'public static class Sample\n{\n    public const int Rate = 2;\n}\n';
const question = 'Change Rate from 2 to 5 in Order.cs and Tax.cs.';

export const files = { 'Order.cs': rate, 'Prices.cs': prices, 'Tax.cs': rate };

export async function run({ place, step, user }) {
  const taken = prices.replace('Tea = 1;', 'Tea = 10;').replace('Jar = 5;', 'Jar = 50;');
  await step('take two of three parts', async () => {
    await user.asks('Raise the prices in Prices.cs.');
    await user.click('Part 2 of 3');
    await user.click('Yes, 2 of 3 parts');
    await user.hears('done');
    expect(place.read('Prices.cs') === taken, JSON.stringify(place.read('Prices.cs')));
  });
  await step('review the reply and undo one of the two changes', async () => {
    await user.click('1 file changed');
    await user.sees('0 of 2 changes kept');
    await user.click('Undo', 'Line 7');
    await user.sees('0 of 1 changes kept');
    expect(place.read('Prices.cs') === left, JSON.stringify(place.read('Prices.cs')));
    await user.presses('Escape');
  });
  await step('give Claude something to remember', async () => {
    await user.asks('Remember the word walrus. Answer with the two letters ok only.');
    await user.hears('ok');
  });
  await step('change two files', async () => {
    await user.asks(question);
    for (const name of ['Order.cs', 'Tax.cs']) {
      await user.sees(`Make this edit to ${name}?`);
      await user.click('Yes');
    }
    await user.hears('Rate is now 5.');
    await user.sees('2 files changed');
  });
  await step('undo one of them', async () => {
    await user.click('2 files changed');
    await user.click('Undo', 'Order.cs');
    await user.sees('undone');
    expect(place.read('Order.cs') === rate, 'Order.cs is not as it was.');
    expect(place.read('Tax.cs') === rate.replace('2', '5'), 'Tax.cs was changed too.');
    await user.presses('Escape');
  });
  await step('talk on', async () => {
    await user.asks('Remember the word giraffe. Answer with the two letters ok only.');
    await user.finds(`document.querySelectorAll('.turn').length===4`, 'The message did not appear.');
    await user.hears('ok');
    await user.waits();
  });
  await step('go back to before the two files', async () => {
    await user.click('Rewind to before this message', question);
    await user.sees('Rewind to before this message?');
    await user.click('Rewind code and conversation');
    await user.has(question);
    await user.sees('Files restored.');
    expect(place.read('Tax.cs') === rate, 'Tax.cs is not as it was.');
    expect(place.read('Prices.cs') === left, 'Prices.cs was changed by a later message.');
  });
  await step('Claude has forgotten what came after', async () => {
    await user.clears();
    await user.asks('Which word should you remember? Answer with that word only.');
    await user.hears('walrus');
  });
  await step('change a command before it runs', async () => {
    await user.asks('Use sed to replace Cup with Mug in Prices.cs.');
    await user.click('Edit');
    await user.clears('.command-box textarea');
    await user.writes(`sed -i 's/Cup/Jug/' "${place.path('Prices.cs')}"`);
    await user.click('Tell Claude to run this instead');
    await user.hears('done');
    expect(place.read('Prices.cs') === left.replace('Cup', 'Jug'), JSON.stringify(place.read('Prices.cs')));
  });
  await step('see what a command changed', async () => {
    await user.asks('Use sed to replace Pot with Vat in Prices.cs.');
    await user.click('Yes');
    await user.hears('done');
    await user.click('.turn:last-child .turn-changes');
    await user.sees('by a command');
    await user.sees('Only listed, because something else can have changed them too.');
    expect(place.read('Prices.cs') === left.replace('Cup', 'Jug').replace('Pot', 'Vat'), JSON.stringify(place.read('Prices.cs')));
    await user.presses('Escape');
  });
}
