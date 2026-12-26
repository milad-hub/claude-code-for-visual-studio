import { expect } from '../flow.mjs';

export const trusted = false;

export async function run({ place, step, trust, user, visible }) {
  await step('the chat asks whether the folder is trusted', () => user.sees('Do you trust this folder?'));
  await step('the page is on the screen', visible);
  await step('nothing has started before the yes', () => expect(!place.log(), 'claude was started in a folder that is not trusted.'));
  const answered = new Date().toISOString();
  await step('trust the folder', trust);
  await step('pick a model', async () => {
    await user.click('#model');
    await user.click('Haiku 5.5');
    await user.sees('Haiku 5.5');
  });
  await step('ask', async () => {
    await user.asks('Remember the word walrus. Answer ok.');
    await user.hears('ok');
  });
  await step('ask again', async () => {
    await user.asks('Which word should you remember? Answer with that word only.');
    await user.hears('walrus');
  });
  await step('one session with both questions is saved, with the chosen model', () => {
    const sessions = place.sessions();
    expect(sessions.length === 1, `${sessions.length} sessions were saved.`);
    const questions = sessions[0].filter((line) => line.type === 'user').map((line) => line.message.content.at(-1).text);
    expect(questions.length === 2 && questions[1].startsWith('Which word'), `The session has other questions: ${questions}`);
    const models = new Set(sessions[0].filter((line) => line.type === 'assistant').map((line) => line.message.model));
    expect(models.size === 1 && models.has('claude-haiku-5-5'), `The answers came from ${[...models]}.`);
    expect(place.log().split(' ')[0] > answered, 'claude was started before the folder was trusted.');
  });
}
