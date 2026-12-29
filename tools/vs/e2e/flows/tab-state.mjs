import { expect } from '../flow.mjs';
import { until } from '../studio.mjs';

const working = '◔';
const needs = '●';
const done = '✓';
const failed = '⚠';
const first = 'Change Price from 3 to 4 in O…';

export const files = { 'Order.cs': 'public static class Order\n{\n    public const int Price = 3;\n}\n' };

export async function run({ another, place, restart, step, studio, user }) {
  const reads = (...names) => until(() => studio.tabNames().join() === names.join(), `The tabs do not read ${names}.`, 20).catch((error) => expect(false, `${error.message} They read ${studio.tabNames()}.`));
  const lookAway = () => studio.command('View.SolutionExplorer');
  const count = async (chat) => {
    place.hold();
    await chat.asks('Count until I stop you.');
  };

  await step('one chat works and is done', async () => {
    await reads('Claude Code');
    await count(user);
    await reads(`${working} Claude Code`);
    place.go();
    await user.waits();
    await reads('Claude Code');
  });
  await step('a reply that ends behind another window is done until you look', async () => {
    await count(user);
    lookAway();
    place.go();
    await reads(`${done} Claude Code`);
    studio.showTab(0);
    await reads('Claude Code');
  });
  await step('a question needs you', async () => {
    await user.asks('Change Price from 3 to 4 in Order.cs.');
    await reads(`${needs} Claude Code`);
    lookAway();
    await reads(`${needs} Claude Code`);
    studio.showTab(0);
    await user.click('Yes');
    await user.waits();
    await reads('Claude Code');
  });
  await step('claude ends behind another window', async () => {
    await count(user);
    await user.hears('1 2 3');
    lookAway();
    process.kill(Number([...place.log().matchAll(/^\S+ (\d+) start /gm)].at(-1)[1]));
    await reads(`${failed} Claude Code`);
    studio.showTab(0);
    await reads('Claude Code');
  });
  await step('two chats have the names of their sessions', async () => {
    const second = await another();
    await reads(first, 'Claude Code');
    await second.asks('Remember the word walrus. Answer with the two letters ok only.');
    await second.hears('ok');
    await reads(first, 'Remember the word walrus. Ans…');
    studio.command('Window.CloseToolWindow');
    await reads('Claude Code');
    await count(await another());
    await reads(first, `${working} Count until I stop you.`);
    studio.showTab(0);
  });
  await step('the session list shows only the chats that work', async () => {
    const rows = `[...document.querySelectorAll('.menu-list .menu-label')].map((el)=>el.textContent).join()`;
    await user.click('#history');
    await user.click('Filter by state');
    await user.click('Working');
    await user.finds(`${rows}==='Count until I stop you.'`, 'The list does not have only the chat that works.');
    await user.presses('Escape');
  });
  await step('no state is left after a restart', async () => {
    await restart(() => place.go());
    await reads('Count until I stop you.', 'Count until I stop you.');
  });
}
