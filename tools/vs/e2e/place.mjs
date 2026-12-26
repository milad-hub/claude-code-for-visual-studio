import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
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

export function makePlace() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'user-flows-')));
  const shop = join(root, 'Shop');
  const data = join(root, 'data');
  const config = join(data, 'config');
  mkdirSync(shop);
  mkdirSync(config, { recursive: true });
  writeFileSync(join(shop, 'Shop.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n');
  writeFileSync(join(shop, 'Shop.slnx'), '<Solution><Project Path="Shop.csproj" /></Solution>\n');
  writeFileSync(join(config, '.claude.json'), JSON.stringify({ projects: { [shop.replaceAll('\\', '/')]: { hasTrustDialogAccepted: true } } }));
  writeFileSync(join(config, 'settings.json'), JSON.stringify({ env: { DISABLE_UPDATES: '1' } }));
  const log = join(config, 'stand-in.log');
  return {
    config,
    data,
    shop,
    solution: join(shop, 'Shop.slnx'),
    log: () => (existsSync(log) ? readFileSync(log, 'utf8') : ''),
    remove: () => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }),
  };
}
