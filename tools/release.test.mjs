import assert from 'node:assert/strict';
import { test } from 'node:test';
import { read, release } from './release.mjs';

const manifest = '<PackageManifest Version="2.0.0"><Identity Id="A" Version="0.3.0" Language="en-US" /></PackageManifest>';
const changelog = '# Changelog\n\n## [Unreleased]\n\n- Later\n\n## [0.3.0] - 2026-12-30\n\nAdded:\n\n- One\n\n## [0.2.0]\n\n- Old\n';

test('version and notes of the release', () => {
  assert.deepEqual(release(manifest, changelog), { version: '0.3.0', notes: 'Added:\n\n- One' });
});

test('a version without notes is refused', () => {
  assert.throws(() => release(manifest.replace('0.3.0', '0.4.0'), changelog), /no notes under "## \[0\.4\.0\]"/);
  assert.throws(() => release(manifest, changelog.replace('Added:\n\n- One', '')), /no notes/);
  assert.throws(() => release('<x/>', changelog), /no version/);
});

test('the store page names the changes of this version', () => {
  const { version } = release(read('src/ClaudeCode.VisualStudio/source.extension.vsixmanifest'), read('CHANGELOG.md'));
  assert.match(read('store/overview.md'), new RegExp(`^## What's new in ${version.replaceAll('.', '\\.')}$`, 'm'));
});
