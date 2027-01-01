import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');

export function release(manifest, changelog) {
  const version = /<Identity [^>]*Version="(\d+\.\d+\.\d+)"/.exec(manifest)?.[1];
  if (!version) throw new Error('The manifest has no version like 1.2.3.');
  const [, ...parts] = changelog.split(/^## /m);
  const part = parts.find((text) => text.startsWith(`[${version}]`));
  const notes = part?.slice(part.indexOf('\n') + 1).trim();
  if (!notes) throw new Error(`CHANGELOG.md has no notes under "## [${version}]".`);
  return { version, notes };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { version, notes } = release(read('src/ClaudeCode.VisualStudio/source.extension.vsixmanifest'), read('CHANGELOG.md'));
  const file = process.argv[2];
  if (file) writeFileSync(file, `${notes}\n`);
  console.log(file ? version : `${version}\n\n${notes}`);
}
