import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, hasComment, isLong } from './limits.mjs';

test('comments are found, but not inside text', () => {
  assert.ok(hasComment('  // a note'));
  assert.ok(hasComment('run(); // a note'));
  assert.ok(hasComment('/* a note */'));
  assert.ok(hasComment('  <!-- a note -->'));
  assert.ok(!hasComment("const link = 'https://example.com';"));
  assert.ok(!hasComment('[InlineData("{ // note }")]'));
  assert.ok(!hasComment('const before = `${link.protocol}//`;'));
  assert.ok(!hasComment('const web = /^https?:\\/\\//i;'));
  assert.ok(!hasComment("const [, path] = /^\\s*(\\/\\/|'x')/.exec(line);"));
  assert.ok(hasComment("total = a / b; // it's half"));
});

test('a line is long after 160 characters', () => {
  assert.ok(!isLong('a'.repeat(160)));
  assert.ok(isLong('a'.repeat(161)));
});

test('more findings than allowed are a problem', () => {
  assert.deepEqual(compare({ long: { 'a.ts': 2 } }, { long: { 'a.ts': 1 } }), [{ rule: 'long', file: 'a.ts', found: 2, allowed: 1 }]);
  assert.deepEqual(compare({ long: { 'b.ts': 1 } }, {}), [{ rule: 'long', file: 'b.ts', found: 1, allowed: 0 }]);
});

test('fewer findings must lower the list', () => {
  assert.deepEqual(compare({}, { long: { 'a.ts': 1 } }), [{ rule: 'long', file: 'a.ts', found: 0, allowed: 1 }]);
  assert.deepEqual(compare({ long: { 'a.ts': 1 } }, { long: { 'a.ts': 1 } }), []);
});
