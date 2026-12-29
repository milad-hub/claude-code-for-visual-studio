import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { expect } from '../flow.mjs';

export const files = {
  'Order.cs': 'public static class Order\n{\n    public const int Tax = 2;\n}\n',
  '.gitignore': '.vs/\nbin/\nobj/\n',
};

export async function run({ place, step, user }) {
  const git = (...more) =>
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...more], { cwd: place.path('.'), encoding: 'utf8' });
  const tree = place.path('.claude\\worktrees\\tax-fix');
  const chip = (text) => user.finds(`(document.getElementById('tree').hidden?'':document.getElementById('tree').textContent.trim())===${JSON.stringify(text)}`, `The header does not show "${text}".`);
  const copy = '.claude/worktrees/tax-fix/Order.cs';
  await step('without Git, a clear message', async () => {
    await user.commands('New chat in a worktree…');
    await user.writes('tax-fix');
    await user.click('Start chat');
    await user.finds(`!!document.querySelector('.dialog-note.bad')`, 'There is no message.');
    await user.click('Cancel');
    expect(!existsSync(tree), 'A folder was made.');
  });
  await step('start a chat in its own copy', async () => {
    git('init', '-q', '-b', 'main');
    git('add', '-A');
    git('commit', '-q', '-m', 'Open the shop');
    await user.commands('New chat in a worktree…');
    await user.writes('tax-fix');
    await user.click('Start chat');
    await chip('tax-fix');
    await user.sees('Visual Studio still shows the main folder.');
    expect(existsSync(tree), 'There is no copy.');
  });
  await step('change a file there and not here', async () => {
    await user.asks('Use sed to replace 2 with 5 in Order.cs.');
    await user.click('Yes');
    await user.waits();
    expect(place.read(copy).includes('Tax = 5') && place.read('Order.cs').includes('Tax = 2'), 'The wrong copy was changed.');
  });
  await step('open its solution in a second Visual Studio', async () => {
    await user.click('Open its solution');
    const query = `Get-CimInstance Win32_Process -Filter "Name='devenv.exe'" | Where-Object { $_.CommandLine -like '*${tree}*' } | ForEach-Object { "$($_.ProcessId) $($_.CommandLine)" }`;
    let found = '';
    for (const end = Date.now() + 15_000; !found && Date.now() < end; ) found = execFileSync('powershell', ['-NoProfile', '-Command', query], { encoding: 'utf8' }).trim();
    const id = Number(found.split(' ')[0]);
    if (id) process.kill(id);
    expect(id && found.includes(`${tree}\\Shop.slnx`) && /\/rootsuffix/i.test(found), `The second Visual Studio is "${found}".`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  });
  await step('back to the main folder, where its session has a mark', async () => {
    await user.click('#tree');
    await user.click('Back to the main folder');
    await chip('');
    await user.click('#history');
    await user.finds(`document.querySelector('.menu-sessions .session-tree')?.innerText.trim()==='tax-fix'`, 'The session has no mark.');
  });
  await step('open the session in its copy again', async () => {
    await user.click('.menu-sessions .menu-row:has(.session-tree)');
    await chip('tax-fix');
    await user.finds(`!!document.querySelector('.answer')`, 'The conversation is not shown.');
  });
  await step('remove the copy after a warning', async () => {
    await user.click('#tree');
    await user.click('Remove…');
    await user.sees('Files that are not committed exist only here and would be lost.');
    await user.click('Remove and lose 1 file');
    await chip('');
    await user.finds(`document.getElementById('dialog-place').hidden`, 'The dialog is still open.');
    for (const end = Date.now() + 15_000; existsSync(tree) && Date.now() < end; ) await new Promise((resolve) => setTimeout(resolve, 200));
    expect(!existsSync(tree) && !git('branch').includes('worktree-tax-fix') && place.read('Order.cs').includes('Tax = 2'), 'The copy or its branch is still there.');
  });
}
