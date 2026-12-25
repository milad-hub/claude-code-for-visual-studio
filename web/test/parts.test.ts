import assert from 'node:assert/strict';
import test from 'node:test';
import { build, isPart, split } from '../src/chat/parts.ts';

const old = 'int a = 1;\nint b = 2;\nint c = 3;\nint d = 4;\nint e = 5;';
const fresh = 'int a = 10;\nint b = 2;\nint c = 30;\nint d = 4;\nint e = 50;';
const count = (before: string, after: string): number => split(before, after).filter(isPart).length;

test('parts are the changed lines between unchanged lines', () => {
  const pieces = split(old, fresh);
  assert.deepEqual(pieces.filter(isPart), [{ before: ['int a = 1;'], after: ['int a = 10;'] }, { before: ['int c = 3;'], after: ['int c = 30;'] }, { before: ['int e = 5;'], after: ['int e = 50;'] }]);
  assert.equal(build(pieces, [false, true, true]), 'int a = 1;\nint b = 2;\nint c = 30;\nint d = 4;\nint e = 50;');
  assert.equal(build(pieces, [true, false, true]), 'int a = 10;\nint b = 2;\nint c = 3;\nint d = 4;\nint e = 50;');
  assert.equal(build(pieces, [true, true, false]), 'int a = 10;\nint b = 2;\nint c = 30;\nint d = 4;\nint e = 5;');
});

test('added and removed lines are parts too', () => {
  const added = split('one\ntwo', 'zero\none\ntwo\nthree');
  assert.equal(build(added, [false, true]), 'one\ntwo\nthree');
  assert.equal(build(added, [true, false]), 'zero\none\ntwo');
  const removed = split('zero\none\ntwo\nthree\n', 'one\ntwo\n');
  assert.equal(build(removed, [false, true]), 'zero\none\ntwo\n');
  assert.equal(build(removed, [true, false]), 'one\ntwo\nthree\n');
});

test('brackets and empty lines alone do not separate parts', () => {
  assert.equal(count('a();\n}\n\nb();', 'x();\n}\n\ny();'), 1);
  assert.equal(count('a();\n}\nkeep();\nb();', 'x();\n}\nkeep();\ny();'), 2);
});

test('a missing last line break is a change of its own', () => {
  const pieces = split('one\ntwo\nthree', 'ONE\ntwo\nthree\n');
  assert.equal(build(pieces, [false, true]), 'one\ntwo\nthree\n');
  assert.equal(build(pieces, [true, false]), 'ONE\ntwo\nthree');
});

test('all parts give the new text and none the old text', () => {
  let seed = 7;
  const random = (limit: number): number => (seed = (seed * 48271) % 2147483647) % limit;
  const text = (): string => Array.from({ length: random(9) }, () => ['a', 'b', 'c', '}', '', 'd\r'][random(6)]).join('\n');
  for (let i = 0; i < 3000; i++) {
    const [before, after] = [text(), text()];
    const pieces = split(before, after);
    const parts = pieces.filter(isPart);
    assert.equal(build(pieces, parts.map(() => true)), after);
    assert.equal(build(pieces, parts.map(() => false)), before);
    assert.ok(parts.every((part) => part.before.join('\n') !== part.after.join('\n') || part.before.length !== part.after.length));
  }
  const [long, other] = [Array.from({ length: 900 }, (_, i) => `a${i}`).join('\n'), Array.from({ length: 900 }, (_, i) => `b${i}`).join('\n')];
  assert.equal(count(long, other), 1);
});
