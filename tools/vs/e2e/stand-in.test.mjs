import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileTools } from './cli/tools.mjs';
import { checkClaude, makePlace, pathWithStandIn, standIn } from './place.mjs';

const usual = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--replay-user-messages', '--permission-prompt-tool', 'stdio'];
const id = '3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f';
let folder;
before(() => (folder = mkdtempSync(join(tmpdir(), 'stand-in-'))));
after(() => rmSync(folder, { recursive: true, force: true }));

const run = (args, ...messages) => {
  const config = join(folder, 'config');
  const input = messages.map((message) => `${JSON.stringify(message)}\n`).join('');
  const { status, stderr, stdout } = spawnSync(process.execPath, [join(standIn, 'main.mjs'), ...args], { cwd: folder, input, encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: config } });
  return { config, events: stdout.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)), status, stderr };
};
const say = (text) => ({ type: 'user', uuid: id, message: { role: 'user', content: [{ type: 'text', text }] } });

const wrong = {
  'an option': [[...usual, '--unknown'], [], /--unknown is not known/],
  'a missing option': [usual.slice(1), [], /missing: -p/],
  'another format': [usual.with(2, 'text'), [], /--input-format must be stream-json/],
  'a request': [usual, [{ type: 'control_request', request_id: '1', request: { subtype: 'new_request' } }], /new_request is not known/],
  'an answer to no question': [usual, [{ type: 'control_response', response: { subtype: 'success', request_id: '1', response: {} } }], /nobody asked/],
  'a message type': [usual, [{ type: 'new_type' }], /new_type is not known/],
  'a text': [usual, [say('Tell me a story.')], /no answer for: Tell me a story/],
  'a session': [[...usual, '--resume', id], [], /No conversation found/],
};
for (const [name, [args, messages, reason]] of Object.entries(wrong))
  test(`the stand-in fails on ${name} it does not know`, () => {
    const { status, stderr } = run(args, ...messages);
    assert.equal(status, 3);
    assert.match(stderr, reason);
  });

test('a chat is saved where the extension looks for it', () => {
  const { config, events, status } = run(usual, say('Answer with the single word pear.'));
  assert.equal(status, 0);
  const { result, session_id } = events.findLast((event) => event.type === 'result');
  assert.equal(result, 'pear');
  const [project] = readdirSync(join(config, 'projects'));
  assert.match(project, /^[a-zA-Z0-9-]+$/);
  const lines = readFileSync(join(config, 'projects', project, `${session_id}.jsonl`), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(lines.map((line) => line.type), ['user', 'file-history-snapshot', 'last-prompt', 'assistant', 'last-prompt']);
  assert.equal(lines[2].lastPrompt, 'Answer with the single word pear.');
  assert.equal(lines[3].parentUuid, id);
});

test('an edit keeps the byte order mark and Windows line endings', () => {
  const file = join(folder, 'Order.cs');
  writeFileSync(file, '\ufeffone\r\ntwo\r\n');
  const { result } = fileTools.Edit({ file_path: file, old_string: 'two', new_string: 'cost $& more' });
  assert.equal(readFileSync(file, 'utf8'), '\ufeffone\r\ncost $& more\r\n');
  assert.deepEqual(result.structuredPatch[0].lines, ['-two', '+cost $& more']);
  assert.throws(() => fileTools.Edit({ file_path: file, old_string: 'three', new_string: '' }), /exactly once/);
});

test('a run stops when another claude comes first', () => {
  const other = join(folder, 'claude.exe');
  assert.throws(() => checkClaude([folder, standIn].join(delimiter), (file) => file === other || file === join(standIn, 'claude.cmd')), /not the stand-in/);
  assert.throws(() => checkClaude(folder, () => false), /no claude/);
  checkClaude(pathWithStandIn(folder), (file) => file === other || file === join(standIn, 'claude.cmd'));
});

test('the place has its own trusted folder and settings', () => {
  const place = makePlace();
  const { projects } = JSON.parse(readFileSync(join(place.config, '.claude.json'), 'utf8'));
  assert.deepEqual(Object.values(projects), [{ hasTrustDialogAccepted: true }]);
  assert.equal(place.log(), '');
  place.remove();
});
