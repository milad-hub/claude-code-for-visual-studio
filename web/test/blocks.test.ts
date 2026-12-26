import assert from 'node:assert/strict';
import { test } from 'node:test';
import { finishedLength, marked } from '../src/ui/blocks.ts';

const html = (text: string): string => marked.parse(text, { async: false });

function drawnInParts(text: string, size: number): string {
  let fixed = '';
  let done = 0;
  for (let at = size; at < text.length + size; at += size) {
    const rest = text.slice(done, at);
    const ready = finishedLength(rest);
    fixed += html(rest.slice(0, ready));
    done += ready;
  }
  return fixed + html(text.slice(done));
}

const answer = `# Total\n\nFirst **line**\nsecond line\n\n1. one\n\n2. two\n   - inner\n\n   more\n3. three\n\nPlain\n===\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n\`\`\`csharp\nvar a = 1;\n\n# no heading\n\`\`\`\n\n> quote\nstill quote\n\n---\n\n    indented\n\n* star\n* star\n\nEnd`;

test('an answer drawn while it grows looks like the whole answer', () => {
  for (const size of [1, 2, 3, 7, 40]) assert.equal(drawnInParts(answer, size), html(answer), `${size} characters at a time`);
});

test('the last two blocks stay open', () => {
  assert.equal(finishedLength('one'), 0);
  assert.equal(finishedLength('one\n\ntwo'), 0);
  assert.equal(finishedLength('one\n\ntwo\n\nthree'), 'one\n\n'.length);
});

test('HTML and link targets keep everything after them open', () => {
  assert.equal(finishedLength('one\n\n<details>\n\ntwo\n\nthree\n\nfour'), 'one\n\n'.length);
  assert.equal(finishedLength('[1]: https://example.com\n\ntwo\n\nthree\n\nfour'), 0);
});
