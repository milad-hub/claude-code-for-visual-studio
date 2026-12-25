import assert from 'node:assert/strict';
import test from 'node:test';
import { matches, wall } from '../src/chat/matches.ts';

test('finds text without looking at case and special signs', () => {
  assert.deepEqual(matches('Total (a+b), total (A+B)', '(a+b)'), [[6, 11], [19, 24]]);
  assert.deepEqual(matches('İstanbul total', 'TOTAL'), [[9, 14]]);
  assert.deepEqual(matches('text', '   '), []);
});

test('spaces match line breaks but not the next block', () => {
  assert.deepEqual(matches('order\n  total', 'order total'), [[0, 13]]);
  assert.deepEqual(matches(`order${wall}total`, 'order total'), []);
});

test('stops at a thousand', () => assert.equal(matches('a'.repeat(5000), 'a').length, 1000));
