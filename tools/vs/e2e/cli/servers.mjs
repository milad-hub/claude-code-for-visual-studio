import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { config } from './session.mjs';

const file = join(config, '.claude.json');
const folder = process.cwd().replaceAll('\\', '/');
const load = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {});
const saved = () => load(file).projects?.[folder]?.mcpServers ?? {};

function save(servers) {
  const all = load(file);
  all.projects = { ...all.projects, [folder]: { ...all.projects?.[folder], mcpServers: servers } };
  writeFileSync(file, JSON.stringify(all));
}

export function findServers({ servers }) {
  const given = servers ? load(servers).mcpServers : {};
  return [...Object.entries(given).map((entry) => [...entry, 'dynamic']), ...Object.entries(saved()).map((entry) => [...entry, 'local'])].map(
    ([name, definition, scope]) => ({ name, status: 'connected', serverInfo: { name, version: '1.0.0' }, config: definition, transport: definition.type ?? 'stdio', scope, source: scope }),
  );
}

export async function changeServers([, action, option, scope, name, ...rest]) {
  if (option !== '--scope' || scope !== 'local') throw new Error('only servers with the scope local are known here');
  const servers = saved();
  if (action === 'add-json' && rest.join() === '-') {
    if (servers[name]) throw new Error(`the server ${name} is already there`);
    save({ ...servers, [name]: JSON.parse(await text(process.stdin)) });
  } else if (action === 'remove' && !rest.length && servers[name]) {
    delete servers[name];
    save(servers);
  } else throw new Error(`the command mcp ${action} is not known here`);
}
