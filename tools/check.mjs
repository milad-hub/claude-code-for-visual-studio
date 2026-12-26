import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const web = `${root}web`;
const project = 'src/ClaudeCode.VisualStudio/ClaudeCode.VisualStudio.csproj';
const audit = ['-p:NuGetAudit=true', '-p:NuGetAuditMode=all'];
const node = (...args) => [process.execPath, args];
const typescript = 'node_modules/typescript/bin/tsc';

const parts = {
  web: () => [
    ['types', ...node(typescript, '--noEmit'), web],
    ['limits', ...node('tools/limits.mjs')],
    ['page tests', ...node('--test', 'test/*.test.ts'), web],
    ['tool tests', ...node('--test', 'tools/**/*.test.mjs')],
    ['message formats', ...node('tools/updates/compatibility.mjs', '--stand-in')],
    ['packages', ...npm('audit', '--audit-level=high'), web],
  ],
  core: () => [
    ['format', 'dotnet', ['format', 'whitespace', '.', '--folder', '--verify-no-changes', '--include', 'src/', 'tests/']],
    ['restore', 'dotnet', ['restore', 'tests/ClaudeCode.Core.Tests', ...audit]],
    ['core tests', 'dotnet', ['test', 'tests/ClaudeCode.Core.Tests', '--no-restore']],
  ],
  secrets: () => [['secrets', ...node('tools/secrets.mjs')]],
  package: () => [
    ['page', ...node('build.mjs'), web],
    ['package', msbuild(), [project, '-restore', '-p:Configuration=Release', ...audit, '-v:m', '-nologo']],
    ['package files', ...node('tools/package-files.mjs', 'src/ClaudeCode.VisualStudio/bin/Release/ClaudeCode.VisualStudio.vsix')],
  ],
  page: () => [
    ['sample page', ...node('build.mjs', '--demo'), web],
    ['page checks', ...node('test/page/run.mjs'), web],
  ],
};

function npm(...args) {
  const windows = process.platform === 'win32';
  return windows ? ['cmd.exe', ['/d', '/c', 'npm', ...args]] : ['npm', args];
}

function msbuild() {
  const finder = `${process.env['ProgramFiles(x86)']}/Microsoft Visual Studio/Installer/vswhere.exe`;
  if (!existsSync(finder)) throw new Error('Visual Studio was not found.');
  const found = execFileSync(finder, ['-latest', '-products', '*', '-find', 'MSBuild/Current/Bin/MSBuild.exe'], { encoding: 'utf8' }).trim();
  if (!found) throw new Error('MSBuild was not found.');
  return found.split(/\r?\n/)[0];
}

function run([name, program, args, folder = root]) {
  const began = Date.now();
  return new Promise((resolve) => {
    const child = spawn(program, args, { cwd: folder });
    let output = '';
    child.stdout.on('data', (data) => (output += data));
    child.stderr.on('data', (data) => (output += data));
    child.on('error', (error) => (output += error.message));
    child.on('close', (code) => {
      const seconds = Math.round((Date.now() - began) / 1000);
      console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${name} ${seconds} s`);
      resolve({ name, output, passed: code === 0 });
    });
  });
}

async function inTurn(part) {
  for (const step of parts[part]()) {
    const result = await run(step);
    if (!result.passed) return result;
  }
  return null;
}

const wanted = process.argv.slice(2);
const unknown = wanted.filter((name) => !(name in parts));
if (unknown.length) throw new Error(`Unknown part ${unknown.join(', ')}. Parts: ${Object.keys(parts).join(', ')}.`);
const chosen = (name) => !wanted.length || wanted.includes(name);
const failed = [];
for (const together of [['web', 'core', 'secrets'], ['package'], ['page']]) failed.push(...(await Promise.all(together.filter(chosen).map(inTurn))).filter(Boolean));
for (const { name, output } of failed) console.log(`\n${name}\n${output.trim()}`);
console.log(failed.length ? `\n${failed.length} failed` : '\nAll checks passed');
process.exitCode = failed.length ? 1 : 0;
