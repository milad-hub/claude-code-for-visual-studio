import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sideQuestion, withEarlier } from '../src/chat/side-question.ts';

test('only /btw itself is a side question', () => {
  assert.equal(sideQuestion.exec('/btw how far?')?.[1], 'how far?');
  assert.equal(sideQuestion.exec('/btw')?.[1], undefined);
  assert.equal(sideQuestion.exec('/btwx'), null);
});

test('the first side question goes out as typed', () => {
  assert.equal(withEarlier('how far?', []), 'how far?');
});

test('a follow-up brings the last three answers, shortened', () => {
  const earlier = ['one', 'two', 'three', 'four'].map((question) => ({ question, answer: 'x'.repeat(3000) }));
  const text = withEarlier('and then?', earlier);
  assert.doesNotMatch(text, /Question: one/);
  assert.match(text, /Question: two\nAnswer: x{2000}\n\nQuestion: three/);
  assert.match(text, /\n\nNew side question: and then\?$/);
});
