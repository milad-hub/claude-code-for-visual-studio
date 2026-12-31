import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { until } from '../studio.mjs';

const menu = 'EditorContextMenus.CodeWindow.ClaudeCode.';
const own = join(process.env.LOCALAPPDATA, 'ClaudeCodeForVisualStudio', 'own-actionsAgentSession.json');
const builtIn = 'Add to Chat,Explain,Fix,Review,Write Tests,Document';

export const files = { 'Order.cs': 'public static class Order\n{\n    public static int Total(int price) => price * 2;\n}\n' };

export async function run({ place, restart, step, studio, user }) {
  rmSync(own, { force: true });
  const names = async (wanted) => until(() => studio.codeMenu() === wanted, `The menu is not ${wanted}.`, 15).catch((error) => { throw new Error(`${error.message} It is ${studio.codeMenu()}`); });
  await step('the menu has the built-in actions', async () => {
    studio.select(place.path('Order.cs'), 1, 4);
    await names(builtIn);
  });
  await step('Review sends the whole selection', async () => {
    studio.command(`${menu}Review`);
    await user.hears('Review: [@Order.cs:1-3]');
    await user.waits();
  });
  await step('Write Tests takes the whole file without a selection', async () => {
    studio.select(place.path('Order.cs'), 2, 2);
    studio.command(`${menu}WriteTests`);
    await user.hears('Write tests: [@Order.cs]');
    await user.waits();
  });
  await step('make an action of my own', async () => {
    await user.commands('Right-click actions');
    await user.sees('No actions of your own yet.');
    await user.click('Add action');
    await user.types('Letters & digits', '.dialog-field:nth-child(1) .dialog-input');
    await user.types('Count the letters in', '.dialog-field:nth-child(2) .dialog-input');
    await user.click('Save');
    await user.sees('Letters & digits');
    await user.presses('Escape');
  });
  await step('it is in the menu, and sends its text with the lines', async () => {
    studio.select(place.path('Order.cs'), 1, 4);
    await names(`${builtIn},Letters && digits`);
    studio.command(`${menu}OwnAction1`);
    await user.hears('Lines 1 to 3 have letters.');
    await user.waits();
  });
  const again = await restart();
  await step('it is still there after a restart', async () => {
    studio.select(place.path('Order.cs'), 1, 4);
    await names(`${builtIn},Letters && digits`);
  });
  await step('remove it', async () => {
    await again.commands('Right-click actions');
    await again.click('.dialog-row');
    await again.click('Remove');
    await again.click('Remove for good?');
    await again.sees('No actions of your own yet.');
    studio.select(place.path('Order.cs'), 2, 2);
    await names(builtIn);
  });
}
