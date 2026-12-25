import assert from 'node:assert/strict';
import test from 'node:test';
import { problemParts, problemsOf } from '../src/chat/problems.ts';

const list = 'mcp__visual-studio__get_errors';
const build = 'mcp__visual-studio__build';

test('the counts come from the report of our own tools only', () => {
  assert.deepEqual(problemsOf(list, 'Error List: 1 error, 2 warnings, 0 messages.\nRows come from…'), { errors: 1, warnings: 2 });
  assert.deepEqual(problemsOf(list, 'Error List for src/A: b.cs: 0 errors, 0 warnings, 3 messages.'), { errors: 0, warnings: 0 });
  assert.equal(problemsOf('mcp__other__get_errors', 'Error List: 1 error, 2 warnings, 0 messages.'), null);
  assert.equal(problemsOf(list, 'No solution or folder is open in Visual Studio, so there are no errors to read.'), null);
});

test('a build also says how it ended', () => {
  const rows = '\nError List: 0 errors, 1 warning, 0 messages.';
  assert.deepEqual(problemsOf(build, `The build failed after 3 s: 0 of 1 projects without errors.${rows}`), { errors: 0, warnings: 1, ended: 'Build failed' });
  assert.deepEqual(problemsOf(build, `The build was cancelled in Visual Studio after 3 s: 0 of 1 projects without errors.${rows}`), { errors: 0, warnings: 1, ended: 'Cancelled' });
  assert.deepEqual(problemsOf(build, `The build succeeded after 3 s: 1 of 1 projects without errors.${rows}`), { errors: 0, warnings: 1 });
});

test('only severity and code of a row are marked', () => {
  assert.deepEqual(problemParts("src\\Order.cs(8,24): error CS0103: The name 'x: error Y: z' [Shop]"), [{ text: 'src\\Order.cs(8,24): ' }, { text: 'error CS0103', kind: 'error' }, { text: ": The name 'x: error Y: z' [Shop]" }]);
  assert.deepEqual(problemParts('warning: Something'), [{ text: 'warning', kind: 'warning' }, { text: ': Something' }]);
  assert.deepEqual(problemParts('A.cs(1,1): message IDE0001: see error CS1: here'), [{ text: 'A.cs(1,1): message IDE0001: see error CS1: here' }]);
  assert.equal(problemParts('Error List: 1 error, 1 warning, 0 messages.'), null);
  assert.equal(problemParts('The build failed after 3 s: 0 of 1 projects without errors.'), null);
});
