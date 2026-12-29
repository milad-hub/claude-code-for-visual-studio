import assert from 'node:assert/strict';
import { test } from 'node:test';
import { move, type SessionGroup } from '../src/panels/groups.ts';

const here = ['a', 'b', 'c'];
const saved = (): SessionGroup[] => [{ name: 'Checkout', ids: ['a', 'gone'] }, { name: 'Bugs', ids: ['elsewhere'] }];

test('a session joins the group with that name', () => {
  assert.deepEqual(move(saved(), ['b', 'c'], 'checkout', here)[0], { name: 'Checkout', ids: ['a', 'gone', 'b', 'c'] });
});

test('a session is in one group only, and an empty group goes', () => {
  assert.deepEqual(move([{ name: 'One', ids: ['a'] }], ['a', 'b'], 'Two', here), [{ name: 'Two', ids: ['a', 'b'] }]);
  assert.deepEqual(move(saved(), ['a', 'gone'], '', here), [saved()[1]]);
});

test('a group of another folder with the same name stays apart', () => {
  assert.deepEqual(move(saved(), ['b'], 'Bugs', here).slice(1), [{ name: 'Bugs', ids: ['elsewhere'] }, { name: 'Bugs', ids: ['b'] }]);
});

test('a group gets a new name with all its sessions', () => {
  assert.deepEqual(move(saved(), ['a', 'gone'], 'checkout', here).at(-1), { name: 'checkout', ids: ['a', 'gone'] });
});
