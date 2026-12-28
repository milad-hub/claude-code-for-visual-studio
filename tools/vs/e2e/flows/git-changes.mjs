import { execFileSync } from 'node:child_process';
import { expect } from '../flow.mjs';

export const files = {
  'Order.cs': 'public static class Order\n{\n    public const int Tax = 2;\n}\n',
  'Price.cs': 'public static class Price\n{\n    public const int Tea = 3;\n}\n',
  '.gitignore': '.vs/\nbin/\nobj/\n',
};

export async function run({ place, sessions, step, studio, user }) {
  const git = (...more) =>
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...more], { cwd: place.path('.'), encoding: 'utf8' });
  const listed = async () => (await sessions())[0].filter((line) => line.type === 'user').at(-1).message.content[0].text;
  await step('without Git, a clear message and nothing sent', async () => {
    await user.commands('Review my changes');
    await user.sees('is not in a Git repository');
  });
  await step('review what is staged, not staged and new', async () => {
    git('init', '-q', '-b', 'main');
    git('add', '-A');
    git('commit', '-q', '-m', 'Open the shop');
    place.write('Order.cs', 'public static class Order\n{\n    public const int Tax = 4;\n}\n');
    git('add', 'Order.cs');
    place.write('New $(tea) @cup.txt', 'tea');
    await user.commands('Review my changes');
    await user.hears('Review: [@Uncommitted changes, 2 files]');
    const text = await listed();
    expect(text.includes('\nStaged:\nM Order.cs\n') && text.includes('\nNew, not in Git yet:\nNew $(tea) @cup.txt\n'), text);
  });
  await step('unsaved text is saved first', async () => {
    studio.typeAbove(place.path('Price.cs'), '// ');
    await user.commands('Review my changes');
    await user.hears('Review: [@Uncommitted changes, 3 files]');
    expect((await listed()).includes('\nNot staged:\nM Price.cs\n'), await listed());
  });
  await step('a commit message, and no commit', async () => {
    await user.commands('Write a commit message');
    await user.hears('feat: change Order.cs');
    expect(git('rev-list', '--count', 'HEAD').trim() === '1', 'Something was committed.');
  });
  await step('mention a commit with @', async () => {
    await user.types('@open');
    await user.finds(`document.querySelector('.menu-row .menu-detail')?.textContent==='Open the shop'`, 'The commit is not offered.');
    await user.presses('Enter');
    await user.finds(`/^\\[@Commit [0-9a-f]{7}\\] $/.test(document.getElementById('input').value)`, 'The commit is not in the box.');
    await user.clears();
  });
}
