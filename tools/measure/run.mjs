import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const file = fileURLToPath(new URL('./numbers.json', import.meta.url));
const run = (program, args, cwd = root) => execFileSync(program, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

run('dotnet', ['build', 'tools/measure', '-c', 'Release', '--nologo', '-v', 'q']);
run(process.execPath, ['build.mjs', '--demo'], `${root}web`);
const output = run(`${root}tools/measure/bin/Release/net472/Measure.exe`, []) + run(process.execPath, ['tools/measure/page.mjs']);
const now = output.trim().split(/\r?\n/).map((line) => line.split('|')).map(([name, ms, mb]) => [name, { ms: Number(ms), mb: Number(mb) }]);

if (process.argv.includes('--record')) writeFileSync(file, `${JSON.stringify(Object.fromEntries(now), null, 2)}\n`);
const recorded = JSON.parse(readFileSync(file, 'utf8'));
let worse = 0;
for (const [name, { ms, mb }] of now) {
  const before = recorded[name];
  if (!before) throw new Error(`No recorded number for "${name}". Run with --record.`);
  const slow = ms > before.ms * 2 + 20;
  const big = mb > before.mb * 1.2 + 0.5;
  if (slow || big) worse++;
  console.log(`${slow || big ? 'FAIL' : 'ok  '} ${name}: ${ms} ms (${before.ms}), ${mb} MB (${before.mb})`);
}
console.log(worse ? `${worse} worse than recorded` : 'Nothing got worse');
process.exitCode = worse ? 1 : 0;
