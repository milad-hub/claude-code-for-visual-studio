import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanPrompt, compactLabel, isInterruption, isSummary, olderEnd, shownFrom, taskNote } from '../src/chat/records.ts';

const prompt = { type: 'user', message: { content: 'Hello' } };
const answer = { type: 'assistant', message: { content: [] } };
const boundary = { type: 'system', subtype: 'compact_boundary' };
const result = { type: 'user', message: { content: [{ type: 'tool_result' }] } };

test('a long session starts at a message of the user', () => {
  assert.equal(olderEnd([prompt, answer]), 0);
  const records = [...Array(100).fill(answer), prompt, result, ...Array(450).fill(answer)];
  assert.equal(olderEnd(records), 100);
  assert.equal(shownFrom(records), 100);
});

test('a session starts at its last summary, unless that shows too little', () => {
  assert.equal(shownFrom([prompt, answer, boundary, ...Array(30).fill(answer)]), 2);
  assert.equal(shownFrom([prompt, boundary, ...Array(30).fill(answer), boundary, answer]), 1);
});

test('hidden text is taken out of a prompt', () => {
  assert.equal(cleanPrompt('Fix it <system-reminder>secret</system-reminder>'), 'Fix it');
  assert.equal(cleanPrompt('<command-name>/compact</command-name><command-args>keep names</command-args>'), '/compact keep names');
});

test('notes about background tasks are read', () => {
  assert.equal(taskNote('Hello'), null);
  assert.deepEqual(taskNote('<task-notification><tool-use-id>t1</tool-use-id><status>failed</status><summary>Command "npm test" failed</summary></task-notification>'), { tool: 't1', status: 'failed', summary: 'Command "npm test" failed' });
});

test('summaries, interruptions and the line about compacting', () => {
  assert.ok(isSummary({ isCompactSummary: true }, ''));
  assert.ok(isSummary({}, 'This session is being continued from a previous conversation that ran out'));
  assert.ok(!isSummary({}, 'Hello'));
  assert.ok(isInterruption('[Request interrupted by user for tool use]'));
  assert.deepEqual(compactLabel({ compact_metadata: { trigger: 'manual', pre_tokens: 154_200 } }), { label: 'Compacted · manual · from 154k tokens', manual: true });
  assert.deepEqual(compactLabel({}), { label: 'Compacted', manual: false });
});
