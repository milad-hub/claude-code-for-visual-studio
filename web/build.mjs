import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const demo = process.argv.includes('--demo');
const out = demo ? 'tmp/demo' : '../src/Parley.VisualStudio/web';
if (!demo) await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await build({ entryPoints: ['src/main.ts'], outfile: `${out}/main.js`, bundle: true, minify: !demo, target: 'chrome120', format: 'iife', charset: 'utf8', legalComments: 'external', sourcemap: demo });
await cp('src/style.css', `${out}/style.css`);
await cp('src/index.html', `${out}/index.html`);
if (demo) {
  await build({ entryPoints: ['demo/host.ts'], outfile: `${out}/demo.js`, bundle: true, format: 'iife' });
  const page = await readFile(`${out}/index.html`, 'utf8');
  await writeFile(`${out}/index.html`, page.replace('<script src="main.js">', '<script src="demo.js"></script><script src="main.js">'));
}
