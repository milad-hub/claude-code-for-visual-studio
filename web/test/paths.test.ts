import assert from 'node:assert/strict';
import { test } from 'node:test';
import { address, mentions } from '../src/chat/path-text.ts';

const found = (text: string): string[] => mentions(text).map(({ path, line, to }) => [path, line, to].filter(Boolean).join(' '));

test('paths are found with their lines', () => {
  assert.deepEqual(found('See src/Order.cs:12, `lib\\Tax.cs:3:7` and (C:/Work/a.cs:12-18).'), ['src/Order.cs 12', 'lib\\Tax.cs 3', 'C:/Work/a.cs 12 18']);
  assert.deepEqual(found('Order.cs. .gitignore: Résumé/été.md!'), ['Order.cs', '.gitignore', 'Résumé/été.md']);
});

test('web addresses, numbers, folders and shares are left alone', () => {
  assert.deepEqual(found('https://example.com/a.cs 1.5 12/24 src/ //server/a.cs \\\\server\\a.cs word ... a%20b.cs C#/x'), []);
});

test('a mention knows its place, and its address opens the lines', () => {
  const text = 'In a/b.cs:4-9.';
  const [mention] = mentions(text);
  assert.equal(text.slice(mention!.at, mention!.at + mention!.text.length), 'a/b.cs:4-9');
  assert.equal(address('x/100% a/b.cs', mention!), 'x/100%25 a/b.cs#L4-L9');
});
