import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visible } from '../src/ui/dom.ts';

test('signs that cannot be seen are written out', () => {
  const signs = [0x0b, 0xad, 0x061c, 0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x2028, 0x202e, 0x2060, 0x2066, 0x3164, 0xfe0f, 0xfeff, 0xe0041];
  for (const sign of signs)
    assert.equal(visible(`echo a${String.fromCodePoint(sign)}b`), `echo a⟨U+${sign.toString(16).toUpperCase().padStart(4, '0')}⟩b`);
  assert.equal(visible('one\rtwo'), 'one⟨U+000D⟩two');
  for (const text of ['caf\u00e9\u200d', 'caf\u00e9\u200dx', '\u0645\u200c\u200c\u0645', '\u2764\ufe0f\ufe0f', '1\ufe0f']) assert.match(visible(text), /⟨U\+/);
});

test('normal text stays as it is', () => {
  for (const text of ['one\r\n\ttwo\n', '1\ufe0f\u20e3', '\u0915\u094d\u200d\u0937', '\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645', '\u2764\ufe0f', '\u{1f468}\u{1f3fd}\u200d\u{1f4bb}', '\u{1f441}\ufe0f\u200d\u{1f5e8}\ufe0f'])
    assert.equal(visible(text), text);
});
