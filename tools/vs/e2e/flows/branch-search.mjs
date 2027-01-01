import { execFileSync } from 'node:child_process';
import { until } from '../studio.mjs';
import { files as order } from './edit.mjs';

export const files = { ...order, '.gitignore': '.vs/\nbin/\nobj/\n' };

export async function run({ place, step, studio, user }) {
  const git = (...more) =>
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...more], {
      cwd: place.path('.'),
      encoding: 'utf8',
      stdio: 'pipe',
    });
  const back = async () => {
    studio.command('View.ClaudeCodeforVisualStudio');
    await user.finds('document.hasFocus()&&document.activeElement.id==="input"', 'The box does not have the focus.');
  };
  const search = async (keys, text) => {
    await until(() => studio.openBranches() || true, 'The list of branches did not open.');
    await until(() => studio.branchSearch() === '', 'The search of the branches is not empty.');
    studio.keys(keys);
    await until(() => studio.branchSearch() === text, 'The letters did not reach the search of the branches.', 5);
  };
  await step('a repository with three branches', () => {
    git('init', '-q', '-b', 'main');
    git('add', '-A');
    git('commit', '-q', '-m', 'Open the shop');
    git('branch', 'dev');
    git('branch', 'feature/zebra');
    studio.open(place.solution);
  });
  await step('letters typed after the chat go into the search of the branches', async () => {
    await back();
    studio.keys('A');
    await user.has('a');
    await search('Z, E, B', 'zeb');
    await user.has('a');
  });
  await step('Enter switches the branch', async () => {
    studio.keys('Down, Enter');
    await until(() => git('branch', '--show-current').trim() === 'feature/zebra', 'The branch is the same.');
  });
  await step('the chat takes the keys again', async () => {
    await back();
    studio.keys('B');
    await user.has('ab');
  });
  await step('also after the list was closed with Esc', async () => {
    await search('Q', 'q');
    studio.keys('Escape');
    await back();
    studio.keys('C');
    await user.has('abc');
  });
}
