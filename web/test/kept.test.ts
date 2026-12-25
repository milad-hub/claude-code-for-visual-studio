import assert from 'node:assert/strict';
import test from 'node:test';
import { reduce } from '../src/chat/kept.ts';

test('keeps files by path and drops pasted pictures', () => {
  const files = [
    { name: 'a.cs:3-5', path: 'C:\\a.cs', from: 3, to: 5 },
    { name: 'shot.png', path: 'C:\\shot.png', mediaType: 'image/png', data: 'AAAA' },
    { name: 'image.png', mediaType: 'image/png', data: 'BBBB' },
    { name: 'unused.cs', path: 'C:\\unused.cs' },
  ];
  assert.deepEqual(reduce({ text: 'see [@a.cs:3-5] and [@shot.png] [@image.png]', files }), {
    text: 'see [@a.cs:3-5] and [@shot.png]',
    files: [{ name: 'a.cs:3-5', path: 'C:\\a.cs', from: 3, to: 5 }, { name: 'shot.png', path: 'C:\\shot.png' }],
    reread: ['C:\\shot.png'],
    lost: true,
  });
});

test('text without files stays as typed', () => assert.deepEqual(reduce({ text: ' two\nlines ', files: [] }), { text: ' two\nlines ', files: [], reread: [], lost: false }));
