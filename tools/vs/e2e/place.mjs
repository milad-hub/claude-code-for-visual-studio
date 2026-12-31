import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const framework = process.env.TEST_FRAMEWORK ?? 'net10.0';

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
  const write = (name, text) => {
    mkdirSync(dirname(path(name)), { recursive: true });
    writeFileSync(path(name), text);
  };
  const fill = (folder, name) => {
    writeFileSync(join(folder, `${name}.csproj`), `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>${framework}</TargetFramework></PropertyGroup></Project>\n`);
    writeFileSync(join(folder, `${name}.slnx`), `<Solution><Project Path="${name}.csproj" /></Solution>\n`);
    return join(folder, `${name}.slnx`);
  };
  const solution = fill(shop, 'Shop');
  for (const [name, text] of Object.entries(files)) write(name, text);
  const go = join(config, 'go');
  const settings = join(config, '.claude.json');
  const trust = (folder = shop) => {
    const { projects } = existsSync(settings) ? JSON.parse(readFileSync(settings, 'utf8')) : {};
    writeFileSync(settings, JSON.stringify({ projects: { ...projects, [folder.replaceAll('\\', '/')]: { hasTrustDialogAccepted: true } } }));
  };
  const neighbour = (name) => {
    const folder = join(root, name);
    mkdirSync(folder);
    trust(folder);
    return fill(folder, name);
  };
  if (trusted) trust();
  writeFileSync(join(config, 'settings.json'), JSON.stringify({ env: { DISABLE_UPDATES: '1' } }));
  const file = join(config, 'stand-in.log');
  const log = () => (existsSync(file) ? readFileSync(file, 'utf8') : '');
  const sessions = (kind = 'projects') => {
    const projects = join(config, kind);
    const files = existsSync(projects) ? readdirSync(projects, { recursive: true }).filter((name) => name.endsWith('.jsonl')) : [];
    return files.map((name) => readFileSync(join(projects, name), 'utf8').trim().split('\n').map((line) => JSON.parse(line)));
  };
  const forgetSession = (word) => {
    const projects = join(config, 'projects');
    const name = readdirSync(projects, { recursive: true }).find((one) => one.endsWith('.jsonl') && readFileSync(join(projects, one), 'utf8').includes(`Remember the word ${word}.`));
    rmSync(join(projects, name));
  };
  const ended = () => {
    const left = [...log().matchAll(/^\S+ (\d+) start /gm)].map(([, id]) => Number(id)).filter(isRunning);
    if (left.length) throw new Error(`Still running: ${left}`);
  };
  return {
    config,
    data,
    ended,
    forgetSession,
    exists: (name) => existsSync(path(name)),
    go: () => writeFileSync(go, ''),
    hold: () => rmSync(go, { force: true }),
    log,
    named: (name) => name,
    neighbour,
    path,
    read: (name) => readFileSync(path(name), 'utf8'),
    servers: () => Object.values(JSON.parse(readFileSync(settings, 'utf8')).projects).flatMap((project) => Object.entries(project.mcpServers ?? {})),
    sessions,
    shop,
    solution,
    title: 'Shop',
    trust,
    write,
    remove: () => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 }),
  };
}
