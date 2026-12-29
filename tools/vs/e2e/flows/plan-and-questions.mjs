import { expect } from '../flow.mjs';

export async function run({ place, step, studio, user }) {
  await step('switch to Plan', async () => {
    await user.click('#mode');
    await user.click('Plan');
    await user.finds(`document.getElementById('mode').innerText.includes('Plan')`, 'The mode is not Plan.');
  });
  await step('change the plan', async () => {
    await user.asks('Plan a file with the word tea.');
    await user.sees('Accept this plan?');
    await user.sees('Write Drink.txt with the word tea.');
    await user.asks('Take coffee instead', '.card-reply');
    await user.sees('Write Drink.txt with the word coffee.');
    expect(!place.exists('Drink.txt'), 'The file was written before the plan was accepted.');
  });
  await step('accept the plan and the edit', async () => {
    await user.click('Yes, and manually approve edits');
    await user.sees('Write Drink.txt?');
    expect(!place.exists('Drink.txt'), 'The edit did not wait for an answer.');
    await user.finds(`document.getElementById('mode').innerText.includes('Manual')`, 'The mode is not Manual.');
    await user.click('Yes');
    await user.hears('Drink.txt says coffee.');
    expect(place.read('Drink.txt') === 'coffee', place.read('Drink.txt'));
  });
  await step('comment on a plan', async () => {
    await user.click('#mode');
    await user.click('Plan');
    await user.asks('Plan a file with the word milk.');
    await user.sees('Write Drink.txt with the word milk.');
    await user.click('Comment on Write Drink.txt with the word milk.');
    await user.writes('Take cocoa instead');
    await user.presses('Enter');
    await user.click('No, send 1 comment');
    await user.sees('Write Drink.txt with the word cocoa.');
  });
  await step('change the plan in the editor', async () => {
    await user.click('Open in editor');
    await studio.proposes('word cocoa');
    studio.typeInDiff('cocoa', 'water');
    await user.sees('You changed this plan in the editor.');
    await user.click('Yes, and manually approve edits');
    await user.sees('Write Drink.txt?');
    expect(!studio.documents().some((file) => file.endsWith('Plan.md')), 'The plan is still open in the editor.');
    await user.click('Yes');
    await user.hears('Drink.txt says water.');
    expect(place.read('Drink.txt') === 'water', place.read('Drink.txt'));
  });
  await step('answer two questions', async () => {
    await user.asks('Ask me what to drink.');
    await user.sees('Tea or coffee?');
    await user.click('Other');
    await user.types('Water', '.card-reply');
    await user.click('.question-submit');
    await user.sees('What goes in it?');
    await user.click('Milk');
    await user.click('Lemon');
    await user.click('.question-submit');
    await user.hears('Water with Milk, Lemon');
  });
  await step('say no to a subagent', async () => {
    await user.asks('Let a subagent write Secret.txt.');
    await user.sees('Write Secret.txt?');
    await user.click('No');
    await user.hears('The subagent says: refused');
    expect(!place.exists('Secret.txt'), 'The file was written after a No.');
  });
}
