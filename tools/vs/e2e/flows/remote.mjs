import { expect } from '../flow.mjs';

export async function run({ sessions: saved, step, user }) {
  await step('turn on Remote Control', async () => {
    await user.commands('Remote Control');
    await user.sees('stored on Anthropic servers');
    await user.click('Turn on');
    await user.sees('https://claude.ai/code/session_standin');
  });
  await step('a message from the phone gets its answer here', async () => {
    await user.presses('Escape');
    await user.sees('Remember the word lantern');
    await user.hears('ok');
  });
  await step('go on here in the same session', async () => {
    await user.asks('Which word should you remember? Answer with that word only.');
    await user.hears('lantern');
    const sessions = await saved();
    expect(sessions.length === 1, `${sessions.length} sessions were saved.`);
  });
  await step('turn it off', async () => {
    await user.click('#remote[data-shown="on"]');
    await user.click('Turn off');
    await user.sees('stored on Anthropic servers');
    await user.presses('Escape');
  });
}
