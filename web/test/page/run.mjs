import { spawn } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { availableParallelism } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(new URL('.', import.meta.url));
const demo = fileURLToPath(new URL('../../tmp/demo/', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const limit = 120_000;

const server = createServer(async (request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://localhost').pathname)).replace(/^[\\/]+/, '') || 'index.html';
  try {
    const body = await readFile(join(demo, path));
    response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const site = `http://127.0.0.1:${server.address().port}`;

const wanted = process.argv.slice(2);
const files = (await readdir(folder)).filter((file) => /^check.*\.mjs$/.test(file) && (!wanted.length || wanted.some((name) => file === `check${name}.mjs`)));
if (!files.length) throw new Error('No matching checks.');
files.sort((a, b) => parseInt(b.slice(5)) - parseInt(a.slice(5)));

function check(file, port) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(folder, file)], { env: { ...process.env, PORT: String(port), SITE: site } });
    let output = '';
    child.stdout.on('data', (data) => (output += data));
    child.stderr.on('data', (data) => (output += data));
    const timer = setTimeout(() => { output += '\nFAIL took too long'; child.kill(); }, limit);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ file, output, passed: code === 0 && !/^FAIL/m.test(output) });
    });
  });
}

const queue = files.map((file, index) => [file, 9421 + index]);
const failed = [];
const work = async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const result = await check(...next);
    console.log(`${result.passed ? 'ok  ' : 'FAIL'} ${result.file}`);
    if (!result.passed) failed.push(result);
  }
};
await Promise.all(Array.from({ length: Math.min(4, Math.ceil(availableParallelism() / 2)) }, work));
server.close();
for (const { file, output } of failed) console.log(`\n${file}\n${output}`);
console.log(`${files.length - failed.length} of ${files.length} page checks passed`);
process.exit(failed.length ? 1 : 0);
