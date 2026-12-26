import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const version = '8.30.1';
const packages = {
  win32: { name: 'windows_x64.zip', sha256: 'd29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e', tar: `${process.env.SystemRoot}/System32/tar.exe`, program: 'gitleaks.exe' },
  linux: { name: 'linux_x64.tar.gz', sha256: '551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb', tar: 'tar', program: 'gitleaks' },
};

const wanted = packages[process.platform];
if (!wanted) throw new Error(`There is no gitleaks for ${process.platform} here.`);
const folder = `${root}tmp/gitleaks-${version}`;
const program = `${folder}/${wanted.program}`;
if (!existsSync(program)) {
  console.log('Downloading gitleaks once');
  const response = await fetch(`https://github.com/gitleaks/gitleaks/releases/download/v${version}/gitleaks_${version}_${wanted.name}`);
  if (!response.ok) throw new Error(`gitleaks could not be downloaded: ${response.status}`);
  const file = Buffer.from(await response.arrayBuffer());
  if (createHash('sha256').update(file).digest('hex') !== wanted.sha256) throw new Error('The gitleaks download is not the expected file.');
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}/${wanted.name}`, file);
  execFileSync(wanted.tar, ['-xf', wanted.name, wanted.program], { cwd: folder });
}
const scans = [['git', '.'], ...['src', 'tests', 'tools', 'docs', 'web/src', 'web/demo', 'web/test'].map((path) => ['dir', path])];
for (const scan of scans) if (spawnSync(program, [...scan, '--no-banner', '--redact'], { cwd: root, stdio: 'inherit' }).status !== 0) process.exitCode = 1;
