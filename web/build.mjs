import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const sheets = ['base', 'header', 'transcript', 'motion', 'markdown', 'welcome', 'composer', 'tasks', 'queue', 'menu', 'cards', 'character', 'questions', 'responsive', 'dialog', 'review', 'worktree', 'context'];
const demo = process.argv.includes('--demo');
const out = demo ? 'tmp/demo' : '../src/ClaudeCode.VisualStudio/web';
if (!demo) await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await build({ entryPoints: ['src/main.ts'], outfile: `${out}/main.js`, bundle: true, minify: !demo, target: 'chrome120', format: 'iife', charset: 'utf8', legalComments: 'none', sourcemap: demo });
await build({ entryPoints: ['src/diagram/draw.ts'], outfile: `${out}/diagrams.js`, bundle: true, minify: true, target: 'chrome120', format: 'iife', charset: 'utf8', legalComments: 'none' });
const licenses = await Promise.all(['@mermaid-js/mermaid-base', 'dompurify', 'marked', 'highlight.js'].map(async (name) => `${name}\n\n${await readFile(`node_modules/${name}/LICENSE`, 'utf8')}`));
await writeFile(`${out}/licenses.txt`, licenses.join('\n\n----\n\n'));
const style = (await Promise.all(sheets.map((name) => readFile(`src/styles/${name}.css`, 'utf8')))).join('');
await writeFile(`${out}/style.css`, style);
await cp('src/index.html', `${out}/index.html`);
if (demo) {
  await build({ entryPoints: ['demo/host.ts'], outfile: `${out}/demo.js`, bundle: true, format: 'iife' });
  const gallery = await build({ entryPoints: ['demo/gallery.ts'], bundle: true, format: 'iife', write: false });
  await writeFile(`${out}/gallery.html`, `<!doctype html><meta charset="utf-8"><title>Mascot</title><style>${style.replaceAll('#perch', '.perch')}${await readFile('demo/gallery.css', 'utf8')}</style><body class="gallery"><script>${gallery.outputFiles[0].text}</script></body>`);
  const page = await readFile(`${out}/index.html`, 'utf8');
  await writeFile(`${out}/index.html`, page.replace('<script src="main.js">', '<script src="demo.js"></script><script src="main.js">'));
}
