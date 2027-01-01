import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanPrompt, compactLabel, isInterruption, isSummary, olderEnd, recordWords, shownFrom, taskNote } from '../src/chat/records.ts';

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

test('the words of a record are those that the chat shows', () => {
  const assistant = (part: object): string => recordWords({ type: 'assistant', message: { content: [part] } });
  assert.equal(recordWords({ type: 'user', message: { content: 'Fix it <system-reminder>secret</system-reminder>' } }), 'Fix it');
  assert.equal(assistant({ type: 'text', text: 'The **VAT** of [Order](Order.cs) is `9`' }), 'The VAT of Order is 9');
  assert.equal(assistant({ type: 'tool_use', name: 'Bash', input: { command: 'npm test', timeout: 5 } }), 'npm test');
  const answered = { type: 'user', message: { content: [{ type: 'tool_result', content: [{ type: 'text', text: 'passed' }] }] } };
  assert.equal(recordWords(answered), 'passed');
  assert.equal(recordWords({ ...answered, toolUseResult: { file: {} } }), '');
  assert.equal(recordWords({ type: 'user', isCompactSummary: true, message: { content: 'long' } }), '');
  assert.equal(recordWords({ type: 'system', content: 'x' }), '');
});

test('notes about background tasks are read', () => {
  assert.equal(taskNote('Hello'), null);
  assert.deepEqual(taskNote('<task-notification><tool-use-id>t1</tool-use-id><status>failed</status><summary>Command "npm test" failed</summary></task-notification>'), { tool: 't1', status: 'failed', summary: 'Command "npm test" failed', report: '' });
  assert.equal(taskNote('<task-notification><tool-use-id>t2</tool-use-id><result>Use `<result>x</result>`.\nDone</result><usage></usage></task-notification>')?.report, 'Use `<result>x</result>`.\nDone');
});

test('summaries, interruptions and the line about compacting', () => {
  assert.ok(isSummary({ isCompactSummary: true }, ''));
  assert.ok(isSummary({}, 'This session is being continued from a previous conversation that ran out'));
  assert.ok(!isSummary({}, 'Hello'));
  assert.ok(isInterruption('[Request interrupted by user for tool use]'));
  assert.deepEqual(compactLabel({ compact_metadata: { trigger: 'manual', pre_tokens: 154_200 } }), { label: 'Compacted · manual · from 154k tokens', manual: true });
  assert.deepEqual(compactLabel({}), { label: 'Compacted', manual: false });
});
