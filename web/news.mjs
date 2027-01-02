import { read } from '../tools/release.mjs';

export function newsIn(manifest, page) {
  const version = /<Identity [^>]*Version="(\d+\.\d+\.\d+)"/.exec(manifest)?.[1];
  const part = page.split(/^## /m).find((text) => text.startsWith(`What's new in ${version}\n`));
  if (!part) throw new Error(`store/overview.md has no "What's new in ${version}".`);
  return { version, text: part.slice(part.indexOf('\n')).trim() };
}

export const news = () => newsIn(read('src/ClaudeCode.VisualStudio/source.extension.vsixmanifest'), read('store/overview.md'));
