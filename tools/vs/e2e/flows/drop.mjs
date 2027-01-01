import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '../flow.mjs';

export { files } from './solution-explorer.mjs';

export async function run({ place, sessions, step, studio, user }) {
  const plans = join(place.shop, '..', 'Plans');
  const copied = (effect) => expect(effect === 'Copy', `The drop ended with ${effect}.`);
  const dragsItems = (...names) => {
    studio.pickItems(...names);
    studio.command('View.ClaudeCodeforVisualStudio');
    studio.command('View.SolutionExplorer');
    copied(studio.drops());
  };
  await step('a file and a folder from Windows', async () => {
    mkdirSync(plans, { recursive: true });
    writeFileSync(join(plans, 'tax.txt'), '20 percent\n');
    copied(studio.drops(place.path('Order.cs'), plans));
    await user.has('[@Order.cs] [@Plans] ');
  });
  await step('a file and a project from Solution Explorer', async () => {
    await user.click('Open in the editor area');
    dragsItems('Notes/note01.txt', 'Apps/Shop');
    await user.has('[@Order.cs] [@Plans] [@note01.txt] [@Shop] ');
  });
  await step('something else is not attached', async () => {
    studio.command('View.ClaudeCodeforVisualStudio');
    studio.drops();
    await user.sees('This cannot be attached. Drop files, folders or projects.');
    await user.has('[@Order.cs] [@Plans] [@note01.txt] [@Shop] ');
  });
  await step('send them with a question', async () => {
    await user.adds('How many paths are these?');
    await user.presses('Enter');
    await user.hears('4 paths.');
  });
  await step('Claude gets the real paths', async () => {
    const [{ message }] = (await sessions())[0].filter((line) => line.type === 'user');
    const text = message.content.at(-1).text;
    for (const path of [place.path('Order.cs'), plans, place.path('notes/note01.txt'), place.shop]) expect(text.includes(`@"${path}"`), `${path} is not in ${text}`);
  });
}
