import assert from 'node:assert/strict';
import test from 'node:test';
import { add, fromCli, join, toCli, used, type Attachment } from '../src/attachments.ts';

const shot: Attachment = { name: 'screenshot.jpg', path: 'C:\\a\\screenshot.jpg', mediaType: 'image/jpeg', data: 'AAAA' };
const rules: Attachment = { name: 'rules.pdf', path: 'D:\\my docs\\rules.pdf', mediaType: 'application/pdf', data: 'BBBB' };
const notes: Attachment = { name: 'notes [1].txt', path: 'E:\\x\\notes [1].txt' };
const text = 'Look [@screenshot.jpg] the screen should match via this document [@rules.pdf] and [@notes [1].txt]';

test('the message keeps its text and order, and comes back the same', () => {
  const files = used(text, [notes, rules, shot]);
  assert.deepEqual(files, [shot, rules, notes]);
  const sent = toCli({ text, files });
  assert.ok(sent.text.startsWith(text));
  assert.deepEqual(sent.images.map((i) => i.data), ['AAAA', 'BBBB']);
  assert.match(sent.text, /\[@notes \[1\]\.txt\]: @"E:\\x\\notes \[1\]\.txt"/);
  assert.deepEqual(fromCli(sent.text, sent.images), { text, files });
});

test('pictures are numbered in the order of the text', () => {
  const other = { ...shot, name: 'b.png', path: 'C:\\b.png', data: 'CCCC' };
  const words = '[@b.png] then [@rules.pdf] then [@screenshot.jpg]';
  const sent = toCli({ text: words, files: used(words, [shot, rules, other]) });
  assert.deepEqual(sent.images.map((i) => i.data), ['CCCC', 'AAAA', 'BBBB']);
  assert.match(sent.text, /\[@b\.png\]: image 1 .*\n\[@rules\.pdf\]: document 1 .*\n\[@screenshot\.jpg\]: image 2 /);
});

test('a second file with the same name gets a number, the same file does not', () => {
  const files: Attachment[] = [];
  assert.equal(add(files, rules), 'rules.pdf');
  assert.equal(add(files, { ...rules, path: 'C:\\other\\Rules.pdf', name: 'Rules.pdf' }), 'Rules (2).pdf');
  assert.equal(add(files, { ...rules }), 'rules.pdf');
});

test('joined drafts keep every link on its own file', () => {
  const a = { name: 'a.png', data: '1', mediaType: 'image/png' };
  const both = join({ text: 'one [@a.png]', files: [a] }, { text: 'two [@a.png] [@a (2).png]', files: [{ ...a, data: '2' }, { ...a, name: 'a (2).png', data: '3' }] });
  assert.equal(both.text, 'one [@a.png]\ntwo [@a (2).png] [@a (2) (2).png]');
  assert.deepEqual(both.files.map((f) => f.data), ['1', '2', '3']);
});

test('messages from other programs keep their pictures', () => {
  const old = fromCli('look', [{ mediaType: 'image/png', data: '1' }, { mediaType: 'image/png', data: '2' }]);
  assert.equal(old.text, 'look');
  assert.equal(join(old).text, '[@image.png] [@image (2).png] look');
});

test('a message without files is sent as it is', () => assert.deepEqual(toCli({ text: 'hi', files: [] }), { text: 'hi', images: [] }));
