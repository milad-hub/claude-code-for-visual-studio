import { existsSync } from 'node:fs';
import { expect } from '../flow.mjs';
import { framework } from '../place.mjs';
import { until } from '../studio.mjs';

const broken = 'public static class Order\n{\n    public static int Total(int price) => price * taxRate;\n}\n';
const slow = '<Target Name="Wait" BeforeTargets="BeforeBuild" Condition="Exists(\'wait.txt\')"><Exec Command="ping -n 60 127.0.0.1 &gt; nul" /></Target>';

export const files = {
  'Order.cs': broken,
  'Shop.csproj': `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>${framework}</TargetFramework></PropertyGroup>${slow}</Project>\n`,
};

export async function run({ place, step, studio, user }) {
  const says = (word, projects) => {
    const wanted = place.real ? `^${word}\\\\b` : `^The build ${word} after \\\\d+ s: ${projects} of 1 projects`;
    return `document.getElementById('send').ariaLabel!=='Stop'&&new RegExp('${wanted}','i').test([...document.querySelectorAll('.answer')].at(-1)?.textContent.trim())`;
  };
  const built = () => existsSync(place.path(`bin/Debug/${framework}/Shop.dll`));
  const build = async () => {
    await user.asks(place.real ? 'Build the whole solution in Visual Studio, once. Change nothing. Answer with one word: failed or succeeded.' : 'Build the solution.');
    await user.sees(`Build ${place.title} in Visual Studio?`);
  };
  const allowMore = async () => {
    await user.finds(`!document.querySelector('.card')`, 'The question stays.');
    await user.finds(`document.getElementById('send').ariaLabel!=='Stop'||!!document.querySelector('.card')`, 'Claude neither ends nor asks.');
    const asks = await user.finds(`!!document.querySelector('.card')`, '', 0.1).then(() => true, () => false);
    if (!asks) return;
    await user.click('Yes');
    await allowMore();
  };
  await step('refuse a build', async () => {
    await build();
    await user.click('No');
    await user.waits();
    if (!place.real) await user.finds(`!document.querySelector('.answer')`, 'It was built after a No.', 1);
    expect(!studio.building() && !built(), 'It was built after a No.');
  });
  await step('allow it', async () => {
    await build();
    await user.click('Yes');
    await user.finds(says('failed', 0), 'Claude does not know that the build failed.', 90);
  });
  await step('the error is in the Error List', async () => {
    studio.command('View.ErrorList');
    await until(() => studio.rows().includes('taxRate'), 'The Error List does not have the error.', 60);
    expect(studio.selectRow('taxRate') === 'selected: 1', 'Not one row is selected.');
  });
  await step('fix it from there', async () => {
    studio.command('OtherContextMenus.ErrorList.FixwithClaude');
    await user.sees('Fix this error: error CS0103:');
    await user.sees('Make this edit to Order.cs?');
    await user.click('Yes');
    await (place.real ? allowMore() : user.hears('taxRate is gone.'));
    expect(place.real ? place.read('Order.cs') !== broken : place.read('Order.cs') === broken.replace('taxRate', '2'), place.read('Order.cs'));
  });
  await step('now the build is good', async () => {
    await build();
    await user.click('Yes');
    await user.finds(says('succeeded', 1), 'The build is not good.', 90);
    expect(built(), 'There is no Shop.dll.');
  });
  await step('stop a long build', async () => {
    place.write('wait.txt', '');
    place.write('Order.cs', broken.replace('taxRate', '3'));
    await build();
    await user.click('Yes');
    await until(studio.building, 'The build does not start.');
    await user.click('Stop');
    await user.waits();
    await until(() => !studio.building(), 'Stop in the chat did not stop the build.', 15);
  });
}
