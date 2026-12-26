import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { play } from './flow.mjs';

const { positionals, values } = parseArgs({ allowPositionals: true, options: { real: { type: 'boolean' }, show: { type: 'boolean' }, studio: { type: 'string' }, times: { type: 'string', default: '1' }, vsix: { type: 'string' } } });
const all = readdirSync(new URL('./flows/', import.meta.url)).map((file) => file.replace('.mjs', ''));
const flows = values.real ? ['first-start', 'edit', 'code', 'broken-build', 'restart'] : all;
const unknown = positionals.filter((name) => !flows.includes(name));
if (unknown.length) throw new Error(`Unknown flow ${unknown.join(', ')}. Flows: ${flows.join(', ')}.`);

if (!process.env.CI && !values.show) {
  const line = [process.execPath, fileURLToPath(import.meta.url), ...process.argv.slice(2), '--show'].map((part) => `"${part}"`).join(' ');
  const hidden = fileURLToPath(new URL('./hidden.ps1', import.meta.url));
  process.exit(spawnSync('pwsh', ['-NoProfile', '-File', hidden, line], { stdio: 'inherit', env: { ...process.env, HIDDEN_DESKTOP: '1' } }).status ?? 1);
}

let { vsix } = values;
let failed = 0;
let played = 0;
for (let turn = 1; turn <= Number(values.times); turn++)
  for (const name of positionals.length ? positionals : flows) {
    const began = Date.now();
    console.log(`\n${name} ${turn}`);
    const passed = await play(name, await import(`./flows/${name}.mjs`), { real: values.real, studio: values.studio, vsix });
    vsix = undefined;
    played++;
    if (!passed) failed++;
    console.log(`${passed ? 'passed' : 'FAILED'} after ${Math.round((Date.now() - began) / 1000)} s`);
  }
console.log(`\n${played - failed} of ${played} passed`);
process.exitCode = failed ? 1 : 0;
