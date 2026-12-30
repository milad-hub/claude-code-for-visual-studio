import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { bundled, licenses } from '../licenses.mjs';

const used = { bytesInOutput: 9 };

test('only packages that are in the output count, each once', () => {
  const inputs = { 'src/main.ts': used, 'node_modules/marked/a.js': used, 'node_modules/marked/b.js': used, 'node_modules/@x/y/z.js': used, 'node_modules/unused/a.js': { bytesInOutput: 0 } };
  assert.deepEqual(bundled([{ outputs: { 'main.js': { inputs } } }]), ['node_modules/@x/y', 'node_modules/marked']);
});

test('the licence of every package is in the text', async () => {
  const { metafile } = await build({ entryPoints: ['src/diagram/draw.ts'], bundle: true, write: false, metafile: true, outfile: 'draw.js' });
  const text = await licenses([metafile]);
  for (const name of ['@mermaid-js/core', '@mermaid-js/diagram-flowchart', 'Copyright (c) 2017 Braintree']) assert.ok(text.includes(name), name);
});
