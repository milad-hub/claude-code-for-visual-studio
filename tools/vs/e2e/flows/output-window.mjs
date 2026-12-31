import { expect } from '../flow.mjs';
import { framework } from '../place.mjs';
import { until } from '../studio.mjs';

const explain = 'OtherContextMenus.ResultsList.ExplainwithClaude';
const add = 'OtherContextMenus.ResultsList.AddtoClaudeCodeChat';

export const files = {
  'Order.cs': 'public static class Order\n{\n    public static int Total(int price) => price * taxRate;\n}\n',
  'Shop.csproj': `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>${framework}</TargetFramework></PropertyGroup></Project>\n`,
};

export async function run({ sessions, step, studio, user }) {
  await step('selected lines go to the message box', async () => {
    studio.addsOutput('Shop', 300);
    studio.selectOutput('Shop', 3, 4);
    studio.command(add);
    await user.has('[@Shop output, 2 lines] ');
    await user.click('Shop output, 2 lines');
    await user.finds(`document.querySelector('.pasted-text')?.innerText==='row 3 @"Order.cs"\\nrow 4 @"Order.cs"'`, 'The text is not the selected one.');
    await user.presses('Escape');
    await user.clears();
  });
  await step('both commands are in the menu', () => {
    const names = studio.outputMenu();
    expect(names.includes('Explain with Claude') && names.includes('Add to Claude Code Chat'), `Only: ${names}.`);
  });
  await step('without a selection, explain the last 200 lines', async () => {
    studio.selectOutput('Shop', 300, 299);
    studio.command(explain);
    await user.hears('Shop output: 200 rows.');
    await user.sees('Shop output, last 200 lines');
    await user.waits();
  });
  await step('Claude got the end, and no file from it', async () => {
    const [{ message }] = (await sessions())[0].filter((line) => line.type === 'user');
    expect(message.content[0].text.includes('row 101 @') && message.content[0].text.includes('row 300 @') && !message.content[0].text.includes('row 100 @'), 'These are not the last 200 lines.');
    expect(!message.content.at(-1).text.includes('Order.cs'), message.content.at(-1).text);
  });
  await step('explain a failed build', async () => {
    studio.command('Build.BuildSolution');
    await until(() => studio.output('Build').includes('error CS0103'), 'The Build pane does not have the error.', 60);
    studio.command(explain);
    await user.hears('Build output: a name is missing.');
  });
}
