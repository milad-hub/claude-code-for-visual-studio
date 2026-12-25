import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, issue, manifestChanges, parse, report, reviewed } from './review.mjs';

const sample = `# Changelog

## 2.1.12

- Bug fixes and reliability improvements

## 2.1.11

## 2.1.10

- [VSCode] Fixed the list (anthropics/claude-code#118341)
- [VSCode] Added a button
- Added a hook for \`stream-json\`
- Self-hosted runner: Changed a permission
- Fixed colors in tmux

## 2.1.9

- Added sessions
`;

test('versions are ordered by number', () => {
  assert.ok(compare('2.1.10', '2.1.9') > 0);
  assert.ok(compare('2.1.9', '2.2.0') < 0);
  assert.equal(compare('2.1.9', '2.1.9'), 0);
});

test('only releases after the reviewed one count', () => {
  const found = report(parse(sample), '2.1.9');
  assert.deepEqual([found.releases, found.to], [3, '2.1.12']);
  assert.deepEqual(found.panel, ['2.1.10 Added a button', '2.1.10 Fixed the list (anthropics/claude-code#118341)']);
  assert.deepEqual(found.cli, ['2.1.10 Added a hook for `stream-json`']);
  assert.equal(found.rest, 3);
});

test('an empty release is counted and named', () => {
  assert.deepEqual(report(parse(sample), '2.1.9').empty, ['2.1.11']);
});

test('nothing new after the last release', () => {
  assert.equal(report(parse(sample), '2.1.12').releases, 0);
});

test('a missing version is an error, not "nothing new"', () => {
  assert.throws(() => report(parse(sample), '2.1.8'), /2\.1\.8 is not in the changelog/);
  assert.throws(() => report(parse(sample), '2.1.13'), /2\.1\.13 is not in the changelog/);
});

test('a changed layout is an error', () => {
  for (const text of ['', '<html></html>', '# Changelog\n\n### 2.1.12\n\n- Added', '# Changelog\n\n## Version 2.1.12\n\n- Added', '# Changelog\n\n## 2.1.12\n\n* Added'])
    assert.throws(() => parse(text), /new layout/, text);
});

test('the reviewed version comes from the tracking file', () => {
  assert.equal(reviewed('| Changelog | 2.1.348 | 2026-12-25 |'), '2.1.348');
  assert.throws(() => reviewed('nothing here'), /tracking file/);
});

test('settings and commands are compared', () => {
  const manifest = (settings, commands) => ({ contributes: { configuration: { properties: Object.fromEntries(settings.map((name) => [name, {}])) }, commands: commands.map((command) => ({ command })) } });
  assert.deepEqual(manifestChanges(manifest(['a', 'b'], ['x']), manifest(['b', 'c'], ['x', 'y'])), ['setting added: c', 'setting removed: a', 'command added: y']);
});

test('changelog text cannot leave the code block of the issue', () => {
  const body = issue(report(parse(sample.replace('Added a button', 'Added ```` @someone')), '2.1.9'));
  const fence = body.match(/^`+/m)[0];
  assert.equal(fence.length, 5);
  assert.equal(body.split('\n').filter((line) => line.startsWith(fence)).length, 2);
  assert.ok(body.indexOf('anthropics/claude-code#') > body.indexOf(fence) && body.indexOf('anthropics/claude-code#') < body.lastIndexOf(fence));
});
