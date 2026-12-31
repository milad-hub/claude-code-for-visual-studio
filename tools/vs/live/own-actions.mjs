import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChat, script } from '../chat.mjs';
import { makePlace, pathWithStandIn } from '../e2e/place.mjs';
import { studio, until } from '../e2e/studio.mjs';

const vsix = process.argv[2];
const own = join(process.env.LOCALAPPDATA, 'ClaudeCodeForVisualStudio', 'own-actionsAgentSession.json');
const starter = fileURLToPath(new URL('../start.ps1', import.meta.url));
process.env.PATH = pathWithStandIn(process.env.PATH);
const place = makePlace({ files: { 'Order.cs': 'class Order\n{\n}\n' } });
const start = (...more) => {
  execFileSync('pwsh', ['-NoProfile', '-File', starter, '-Target', place.solution, '-Data', place.data, '-FirstLayout', ...more]);
  script('first-start', '-Title', place.title);
};
const shown = () => {
  studio.select(place.path('Order.cs'), 1, 2);
  return studio.codeMenu().endsWith('Document,Speed');
};

writeFileSync(own, '[{"name":"Speed","prompt":"Faster:"}]');
try {
  start(...(vsix ? ['-Vsix', vsix] : []));
  await openChat();
  script('code', '-CloseChats');
  script('close');
  start();
  await until(shown, 'The own action is not in the menu.', 60);
  console.log('ok   an own action is in the menu before a chat was opened');
} finally {
  script('close');
  rmSync(own, { force: true });
  place.remove();
}
