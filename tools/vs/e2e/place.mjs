import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const standIn = fileURLToPath(new URL('./cli/', import.meta.url));

export const pathWithStandIn = (path) => [standIn, path].join(delimiter);

export function checkClaude(path, exists = existsSync) {
  const folders = path.split(delimiter).map((folder) => folder.trim().replaceAll('"', '')).filter((folder) => folder && isAbsolute(folder));
  const found = folders.flatMap((folder) => [join(folder, 'claude.exe'), join(folder, 'claude.cmd')]).find(exists);
  if (found !== join(standIn, 'claude.cmd')) throw new Error(`Visual Studio would start ${found ?? 'no claude'} and not the stand-in. Nothing was started.`);
}

const isRunning = (id) => {
  try {
    return process.kill(id, 0);
  } catch {
    return false;
  }
};

export function makePlace({ files = {}, trusted = true } = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'user-flows-')));
  const shop = join(root, 'Shop');
  const data = join(root, 'data');
  const config = join(data, 'config');
  mkdirSync(shop);
  mkdirSync(config, { recursive: true });
  const path = (name) => join(shop, name);
  const write = (name, text) => writeFileSync(path(name), text);
  write('Shop.csproj', '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n');
  write('Shop.slnx', '<Solution><Project Path="Shop.csproj" /></Solution>\n');
  for (const [name, text] of Object.entries(files)) write(name, text);
  const go = join(config, 'go');
  const trust = () => writeFileSync(join(config, '.claude.json'), JSON.stringify({ projects: { [shop.replaceAll('\\', '/')]: { hasTrustDialogAccepted: true } } }));
  if (trusted) trust();
  writeFileSync(join(config, 'settings.json'), JSON.stringify({ env: { DISABLE_UPDATES: '1' } }));
  const file = join(config, 'stand-in.log');
  const log = () => (existsSync(file) ? readFileSync(file, 'utf8') : '');
  const sessions = () => {
    const projects = join(config, 'projects');
    const files = existsSync(projects) ? readdirSync(projects, { recursive: true }).filter((name) => name.endsWith('.jsonl')) : [];
    return files.map((name) => readFileSync(join(projects, name), 'utf8').trim().split('\n').map((line) => JSON.parse(line)));
  };
  const ended = () => {
    const left = [...log().matchAll(/^\S+ (\d+) start /gm)].map(([, id]) => Number(id)).filter(isRunning);
    if (left.length) throw new Error(`Still running: ${left}`);
  };
  return {
    config,
    data,
    ended,
    go: () => writeFileSync(go, ''),
    hold: () => rmSync(go, { force: true }),
    log,
    path,
    read: (name) => readFileSync(path(name), 'utf8'),
    sessions,
    shop,
    solution: join(shop, 'Shop.slnx'),
    trust,
    write,
    remove: () => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 }),
  };
}
