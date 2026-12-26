import { readdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { play } from './flow.mjs';

const { positionals, values } = parseArgs({ allowPositionals: true, options: { studio: { type: 'string' }, times: { type: 'string', default: '1' }, vsix: { type: 'string' } } });
const flows = readdirSync(new URL('./flows/', import.meta.url)).map((file) => file.replace('.mjs', ''));
const unknown = positionals.filter((name) => !flows.includes(name));
if (unknown.length) throw new Error(`Unknown flow ${unknown.join(', ')}. Flows: ${flows.join(', ')}.`);

let { vsix } = values;
let failed = 0;
let played = 0;
for (let turn = 1; turn <= Number(values.times); turn++)
  for (const name of positionals.length ? positionals : flows) {
    const began = Date.now();
    console.log(`\n${name} ${turn}`);
    const passed = await play(name, await import(`./flows/${name}.mjs`), { studio: values.studio, vsix });
    vsix = undefined;
    played++;
    if (!passed) failed++;
    console.log(`${passed ? 'passed' : 'FAILED'} after ${Math.round((Date.now() - began) / 1000)} s`);
  }
console.log(`\n${played - failed} of ${played} passed`);
process.exitCode = failed ? 1 : 0;
