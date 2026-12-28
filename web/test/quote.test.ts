import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quoted, withQuote } from '../src/chat/quote-text.ts';

test('every line is quoted, and no name in it attaches a file', () => {
  assert.equal(quoted('  one\r\n\n\n\ntwo @src/a.cs\n'), '> one\n>\n> two @ src/a.cs');
});

test('the quote goes before what is typed, after earlier quotes', () => {
  assert.equal(withQuote('> a', ''), '> a\n\n');
  assert.equal(withQuote('> a', 'why?'), '> a\n\nwhy?');
  assert.equal(withQuote('> b', '> a\n> c\n\nwhy?'), '> a\n> c\n\n> b\n\nwhy?');
  assert.equal(withQuote('> b', withQuote('> a', '')), '> a\n\n> b\n\n');
});
