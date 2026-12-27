import { expect, pickHaiku } from '../flow.mjs';

export const trusted = false;

async function asksForTrust({ place, step, trust, user, visible }) {
  await step('the chat asks whether the folder is trusted', () => user.sees('Do you trust this folder?'));
  await step('the page is on the screen', visible);
  await step('nothing has started before the yes', () => expect(!place.log(), 'claude was started in a folder that is not trusted.'));
  const answered = new Date().toISOString();
  await step('trust the folder', trust);
  return answered;
}

export async function run({ place, sessions: saved, step, trust, user, visible }) {
  const answered = !place.real && (await asksForTrust({ place, step, trust, user, visible }));
  await step('pick a model', () => pickHaiku(user));
  await step('ask', async () => {
    await user.asks('Remember the word walrus. Answer with the two letters ok only.');
    await user.hears('ok');
  });
  await step('ask again', async () => {
    await user.asks('Which word should you remember? Answer with that word only.');
    await user.hears('walrus');
  });
  await step('one session with both questions is saved, with the chosen model', async () => {
    const sessions = await saved();
    expect(sessions.length === 1, `${sessions.length} sessions were saved.`);
    const questions = sessions[0].filter((line) => line.type === 'user').map((line) => line.message.content.at(-1).text);
    expect(questions.length === 2 && questions[1].startsWith('Which word'), `The session has other questions: ${questions}`);
    const models = new Set(sessions[0].filter((line) => line.type === 'assistant').map((line) => line.message.model));
    expect(models.size === 1 && [...models][0].startsWith('claude-haiku-5-5'), `The answers came from ${[...models]}.`);
    expect(!answered || place.log().split(' ')[0] > answered, 'claude was started before the folder was trusted.');
  });
}
