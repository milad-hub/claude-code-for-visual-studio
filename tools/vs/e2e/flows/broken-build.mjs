import { existsSync } from 'node:fs';
import { expect } from '../flow.mjs';
import { until } from '../studio.mjs';

const broken = 'public static class Order\n{\n    public static int Total(int price) => price * taxRate;\n}\n';
const question = 'Build Shop in Visual Studio?';
const slow = '<Target Name="Wait" BeforeTargets="BeforeBuild" Condition="Exists(\'wait.txt\')"><Exec Command="ping -n 60 127.0.0.1 &gt; nul" /></Target>';

export const files = {
  'Order.cs': broken,
  'Shop.csproj': `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup>${slow}</Project>\n`,
};

export async function run({ place, step, studio, user }) {
  const built = () => existsSync(place.path('bin/Debug/net10.0/Shop.dll'));
  const build = async () => {
    await user.asks('Build the solution.');
    await user.sees(question);
  };
  await step('refuse a build', async () => {
    await build();
    await user.click('No');
    await user.waits();
    await user.finds(`!document.querySelector('.answer')`, 'It was built after a No.', 1);
    expect(!studio.building() && !built(), 'It was built after a No.');
  });
  await step('allow it', async () => {
    await build();
    await user.click('Yes');
    await user.finds(`/^The build failed after \\d+ s: 0 of 1 projects/.test([...document.querySelectorAll('.answer')].at(-1)?.textContent.trim())`, 'Claude does not know that the build failed.', 90);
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
    await user.hears('taxRate is gone.');
    expect(place.read('Order.cs') === broken.replace('taxRate', '2'), place.read('Order.cs'));
  });
  await step('now the build is good', async () => {
    await build();
    await user.click('Yes');
    await user.finds(`/^The build succeeded after \\d+ s: 1 of 1 projects/.test([...document.querySelectorAll('.answer')].at(-1)?.textContent.trim())`, 'The build is not good.', 90);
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
