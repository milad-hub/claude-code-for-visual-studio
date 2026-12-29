import assert from 'node:assert/strict';
import { test } from 'node:test';
import { choiceFor, readWish, sentText, wishText, withoutRequest } from '../src/chat/consult.ts';
import { cleanPrompt } from '../src/chat/records.ts';

test('the first word chooses the action', () => {
  assert.deepEqual(readWish('/consult review the tax code'), { action: 'review', text: 'the tax code' });
  assert.deepEqual(readWish('/consult Plan'), { action: 'plan', text: '' });
  assert.deepEqual(readWish('/consult reviewers are late?'), { action: 'ask', text: 'reviewers are late?' });
  assert.deepEqual(readWish('/consult'), { action: 'ask', text: '' });
  assert.equal(readWish('/consults a'), null);
  assert.equal(readWish('please /consult'), null);
});

test('a wish becomes the same command again', () => {
  for (const typed of ['/consult is it right?', '/consult review', '/consult final add tax once\nand test it']) assert.equal(wishText(readWish(typed)!), typed);
});

test('Claude never gets a command', () => {
  assert.equal(sentText('/clear now'), 'clear now');
  assert.equal(sentText(''), 'Get a second opinion on this.');
});

test('a saved prompt shows the command the user typed', () => {
  const request = (action: string): string => `\n\n<consult_request id="a1" action="${action}">\nDo this\n</consult_request>`;
  assert.equal(cleanPrompt(`is it right?${request('ask')}`), '/consult is it right?');
  assert.equal(cleanPrompt(sentText('') + request('review')), '/consult review');
  assert.equal(withoutRequest(`Look at [@a.cs]\n\n<attached_files>\n[@a.cs]: @"a.cs"\n</attached_files>${request('review')}`), '/consult review Look at [@a.cs]\n\n<attached_files>\n[@a.cs]: @"a.cs"\n</attached_files>');
  assert.equal(cleanPrompt('no request'), 'no request');
});

test('an action without its own choice uses the default', () => {
  assert.deepEqual(choiceFor(undefined, 'ask'), { provider: 'claude' });
  const settings = { choice: { provider: 'codex' }, actions: { review: { provider: 'claude', model: 'opus' } } };
  assert.deepEqual(choiceFor(settings, 'ask'), { provider: 'codex' });
  assert.deepEqual(choiceFor(settings, 'review'), { provider: 'claude', model: 'opus' });
});
