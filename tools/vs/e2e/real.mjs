import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { forget } from '../chat.mjs';
import { framework } from './place.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url)).replace(/[\\/]$/, '');
const project = `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>${framework}</TargetFramework></PropertyGroup></Project>\n`;
const running = 'Get-CimInstance Win32_Process -Filter "Name = \'claude.exe\' and ParentProcessId = $(Get-Content tmp/test-vs.pid)" | ForEach-Object ProcessId';

export function makeRealPlace({ files = {} } = {}) {
  const shop = join(root, 'tmp', 'real-flow');
  const solution = join(root, 'live-check.slnx');
  if (existsSync(solution)) throw new Error(`${solution} is already there.`);
  rmSync(shop, { recursive: true, force: true });
  mkdirSync(shop, { recursive: true });
  const data = realpathSync.native(mkdtempSync(join(tmpdir(), 'user-flows-')));
  const path = (name) => join(shop, name);
  const write = (name, text) => writeFileSync(path(name), text);
  for (const [name, text] of Object.entries({ 'Shop.csproj': project, ...files })) write(name, text);
  writeFileSync(solution, '<Solution><Project Path="tmp/real-flow/Shop.csproj" /></Solution>\n');
  const saved = join(homedir(), '.claude', 'projects', root.replace(/[^a-z0-9]/gi, '-'));
  const ids = new Set();
  const note = async (chat) => {
    for (const id of await chat.run(`Object.entries(localStorage).filter(([key])=>key.startsWith('last:')).map(([,id])=>id)`)) if (id) ids.add(id);
  };
  return {
    data,
    ended() {
      const left = execFileSync('powershell.exe', ['-NoProfile', '-Command', running], { encoding: 'utf8', cwd: root }).trim();
      if (left) throw new Error(`Still running: ${left}`);
    },
    log: () => '',
    named: (name) => `tmp/real-flow/${name}`,
    note,
    path,
    read: (name) => readFileSync(path(name), 'utf8'),
    real: true,
    async sessions(chat) {
      await note(chat);
      return [...ids].map((id) => readFileSync(join(saved, `${id}.jsonl`), 'utf8').trim().split('\n').map((line) => JSON.parse(line)));
    },
    solution,
    title: 'live-check',
    write,
    async forget(chat) {
      await note(chat);
      await chat.run(`document.getElementById('send').ariaLabel==='Stop'&&document.getElementById('send').click()`);
      await chat.until(`document.getElementById('send').ariaLabel!=='Stop'`, 15);
      if (ids.size) await forget(chat, [...ids]);
      const left = [...ids].filter((id) => existsSync(join(saved, `${id}.jsonl`)));
      if (left.length) throw new Error(`Test sessions not deleted: ${left}`);
    },
    remove() {
      for (const old of [solution, shop, data]) rmSync(old, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
    },
  };
}
