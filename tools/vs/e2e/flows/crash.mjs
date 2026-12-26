import { expect } from '../flow.mjs';

const which = 'Which word should you remember? Answer with that word only.';

export async function run({ place, reach, step, studio, user }) {
  await step('say something to remember', async () => {
    await user.asks('Remember the word walrus. Answer with the two letters ok only.');
    await user.hears('ok');
    await user.waits();
  });
  await step('claude ends in the middle of a reply', async () => {
    await user.asks('Stop in the middle of this reply.');
    await user.sees('The claude process ended (code 1). Your next message continues this session.');
    await user.waits();
  });
  await step('the next message goes on', async () => {
    await user.asks(which);
    await user.hears('walrus');
    await user.waits();
  });
  await step('the browser ends', async () => {
    studio.endBrowser();
    const { length } = /The browser part of the chat stopped\./.exec(await studio.problem()) ?? [];
    expect(length, 'The message names another problem.');
  });
  await step('Retry brings the conversation back', async () => {
    studio.retry();
    const again = await reach();
    await again.sees('Remember the word walrus.');
    await again.hears('walrus');
    await again.asks(which);
    await again.finds(`document.querySelectorAll('.answer').length===3`, 'There is no new answer.');
    await again.hears('walrus');
  });
  await step('it is one session', () => expect(place.sessions().length === 1, `${place.sessions().length} sessions were saved.`));
}
