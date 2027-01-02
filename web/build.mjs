import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { licenses } from './licenses.mjs';
import { news } from './news.mjs';

const sheets = ['base', 'header', 'transcript', 'motion', 'markdown', 'welcome', 'composer', 'drop', 'tasks', 'queue', 'menu', 'cards', 'direction', 'character', 'questions', 'responsive', 'dialog', 'review', 'worktree', 'context'];
const demo = process.argv.includes('--demo');
const out = demo ? 'tmp/demo' : '../src/ClaudeCode.VisualStudio/web';
if (!demo) await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const define = { extensionNews: JSON.stringify(news()) };
const page = await build({ entryPoints: ['src/main.ts'], define, outfile: `${out}/main.js`, bundle: true, minify: !demo, target: 'chrome120', format: 'iife', charset: 'utf8', legalComments: 'none', metafile: true, sourcemap: demo });
const diagrams = await build({ entryPoints: ['src/diagram/draw.ts'], outfile: `${out}/diagrams.js`, bundle: true, minify: true, target: 'chrome120', format: 'iife', charset: 'utf8', legalComments: 'none', metafile: true });
await writeFile(`${out}/licenses.txt`, await licenses([page.metafile, diagrams.metafile]));
const style = (await Promise.all(sheets.map((name) => readFile(`src/styles/${name}.css`, 'utf8')))).join('');
await writeFile(`${out}/style.css`, style);
await cp('src/index.html', `${out}/index.html`);
if (demo) {
  await build({ entryPoints: ['demo/host.ts'], outfile: `${out}/demo.js`, bundle: true, format: 'iife' });
  const gallery = await build({ entryPoints: ['demo/gallery.ts'], bundle: true, format: 'iife', write: false });
  await writeFile(`${out}/gallery.html`, `<!doctype html><meta charset="utf-8"><title>Mascot</title><style>${style.replaceAll('#perch', '.perch')}${await readFile('demo/gallery.css', 'utf8')}</style><body class="gallery"><script>${gallery.outputFiles[0].text}</script></body>`);
  const html = await readFile(`${out}/index.html`, 'utf8');
  await writeFile(`${out}/index.html`, html.replace('<script src="main.js">', '<script src="demo.js"></script><script src="main.js">'));
}
