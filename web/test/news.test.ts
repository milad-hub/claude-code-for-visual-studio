import assert from 'node:assert/strict';
import { test } from 'node:test';
import { news, newsIn } from '../news.mjs';

const manifest = '<PackageManifest Version="2.0.0"><Identity Id="A" Version="0.3.0" /></PackageManifest>';

test('the text of this version, up to the next heading', () => {
  assert.deepEqual(newsIn(manifest, "# A\n\n## What's new in 0.3.0\n\n- One\n- Two\n\n## Start\n\nThree\n"), { version: '0.3.0', text: '- One\n- Two' });
  assert.throws(() => newsIn(manifest, "## What's new in 0.3.01\n\n- One\n"), /no "What's new in 0\.3\.0"/);
});

test('the page gets a list with a link to all changes', () => {
  const { text } = news();
  assert.match(text, /^- /);
  assert.match(text, /\[Full changelog\]\(https:\/\/github\.com\//);
});
