import { join } from 'node:path';
import { expect } from '../flow.mjs';
import { framework } from '../place.mjs';
import { until } from '../studio.mjs';

const notes = Array.from({ length: 22 }, (_, i) => `note${String(i + 1).padStart(2, '0')}.txt`);
const menus = ['Item', 'Folder', 'Project', 'Solution Folder', ...['Item', 'Project', 'Solution Folder', 'Project/Folder'].map((kind) => `Cross Project Multi ${kind}`)];

export const files = {
  'Shop.csproj': `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup><TargetFramework>${framework}</TargetFramework></PropertyGroup>
  <ItemGroup><Compile Include="..\\Shared\\Outside.cs" Link="Outside.cs" /></ItemGroup>
</Project>
`,
  'Shop.slnx': `<Solution>
  <Folder Name="/Apps/"><Project Path="Shop.csproj" /></Folder>
  <Folder Name="/Notes/">${notes.map((name) => `<File Path="notes/${name}" />`).join('')}</Folder>
</Solution>
`,
  'Order.cs': 'class Order { }\n',
  'Parts/Tax.cs': 'class Tax { }\n',
  '../Shared/Outside.cs': 'class Outside { }\n',
  ...Object.fromEntries(notes.map((name) => [`notes/${name}`, `${name}\n`])),
};

export async function run({ place, sessions, step, studio, user }) {
  const adds = async (links, ...names) => {
    studio.pickItems(...names);
    studio.command('ProjectandSolutionContextMenus.Project.AddtoClaudeCodeChat');
    await user.has(`${links.map((name) => `[@${name}]`).join(' ')} `);
  };
  await step('the command is in the menu of every kind of selection', () => {
    const found = studio.menusWithAdd(menus);
    expect(`${found}` === `${menus}`, `Only in ${found}.`);
  });
  await step('a solution folder gives its files, at most 20', async () => {
    await adds(notes.slice(0, 20), 'Notes');
    await user.sees('2 more selected items were left out.');
    await user.clears();
  });
  await step('a project becomes its folder, also through its solution folder', async () => {
    await adds(['Shop'], 'Apps/Shop');
    await user.clears();
    await adds(['Shop'], 'Apps');
    await user.clears();
  });
  await step('a file, a linked file and a folder together', () => adds(['Order.cs', 'Outside.cs', 'Parts'], 'Apps/Shop/Order.cs', 'Apps/Shop/Outside.cs', 'Apps/Shop/Parts'));
  await step('send them with a question', async () => {
    await user.adds('How many paths are these?');
    await user.presses('Enter');
    await user.hears('3 paths.');
  });
  await step('Claude gets the real paths', async () => {
    const [{ message }] = (await sessions())[0].filter((line) => line.type === 'user');
    const text = message.content.at(-1).text;
    for (const path of [place.path('Order.cs'), join(place.shop, '..', 'Shared', 'Outside.cs'), place.path('Parts')]) expect(text.includes(`@"${path}"`), `${path} is not in ${text}`);
  });
  await step('the same with a folder instead of a solution', async () => {
    studio.openFolder(place.shop);
    await until(() => studio.pickItems('Parts', 'Order.cs'), 'The folder does not show its files.');
    expect(`${studio.menusWithAdd(['Workspace Context Menu'])}`, 'The menu does not have the command.');
    await adds(['Parts', 'Order.cs'], 'Parts', 'Order.cs');
  });
}
