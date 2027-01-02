import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { port, script, sleep } from '../chat.mjs';

export async function until(look, what, seconds = 30) {
  let problem = '';
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(300))
    try {
      const found = await look();
      if (found) return found;
    } catch (error) {
      problem = ` ${error.stderr ?? error.message}`.slice(0, 500);
    }
  throw new Error(`${what}${problem}`);
}

const code = (...args) => script('code', ...args.map(String));

async function listen() {
  const file = fileURLToPath(new URL('../screen-reader.ps1', import.meta.url));
  const reader = spawn('powershell.exe', ['-NoProfile', '-MTA', '-ExecutionPolicy', 'Bypass', '-File', file, '-Listen'], { stdio: ['ignore', 'pipe', 'inherit'] });
  let heard = '';
  reader.stdout.setEncoding('utf8').on('data', (text) => (heard += text));
  const hears = async (what) => {
    for (const end = Date.now() + 20_000; !what.test(heard); await sleep(200)) if (Date.now() > end) throw new Error(`A screen reader does not hear ${what} but ${heard.slice(-600)}`);
  };
  await hears(/^listening/m);
  return { hears };
}

export const studio = {
  addsOutput: (pane, rows) => script('output', '-Pane', pane, '-Rows', String(rows)),
  branchSearch: () => script('branches', '-Typed'),
  bulb: () => script('bulb').split(/\r?\n/),
  building: () => script('command', '-Building') === 'True',
  askAboutException: () => until(() => ((found) => found.shown && found)(JSON.parse(script('exception', '-Click'))), 'The exception window has no Ask Claude Code.'),
  command: (name) => script('command', '-Command', name),
  documents: () => code('-Documents').split(/\r?\n/),
  async debug() {
    script('debug', '-Start');
    await until(() => script('debug', '-Mode') === 'stopped', 'The program did not stop.', 60);
  },
  drops: (...files) => script('drag', ...(files.length ? ['-Files', files.join('|')] : [])),
  endBrowser() {
    const find = `Get-Process -Id (Get-NetTCPConnection -LocalPort ${port} -State Listen).OwningProcess | Where-Object ProcessName -eq msedgewebview2`;
    const ended = execFileSync('powershell.exe', ['-NoProfile', '-Command', `${find} | ForEach-Object { Stop-Process $_ -Force; $_.Id }`], { encoding: 'utf8' }).trim();
    if (!/^\d+$/.test(ended)) throw new Error(`Not one browser was ended: ${ended}`);
  },
  codeMenu: () => script('code', '-Menu').split(/\r?\n/).join(),
  font: (name) => code('-Font', name),
  keys: (keys) => script('keys', '-Keys', keys),
  listen,
  menusWithAdd: (menus) => script('explorer', '-Menu', menus.join('|')).split(/\r?\n/),
  openBranches: () => script('branches', '-Open'),
  openFolder: (folder) => script('command', '-Command', 'File.OpenFolder', '-Arguments', folder),
  open: (solution) => until(() => script('command', '-Solution', solution), 'The solution did not open.'),
  problem: () => until(() => JSON.parse(script('problem')).text, 'No message with Retry is shown.'),
  proposes: (text) => until(() => code('-Find', text), `The diff does not show ${text}.`),
  readPage: () => script('screen-reader').split(/\r?\n/),
  retry: () => script('problem', '-Retry'),
  rows: () => script('rows'),
  outputMenu: () => script('output', '-Menu').split(/\r?\n/),
  output: (pane) => script('output', '-Pane', pane),
  selectOutput: (pane, from, to) => script('output', '-Pane', pane, '-From', String(from), '-To', String(to)),
  pickFromBulb: (name) => script('bulb', '-Pick', name),
  pickItems: (...names) => script('explorer', '-Select', names.join('|')),
  select: (file, from, to) => code('-File', file, '-From', from, '-To', to),
  selectRow: (match) => script('rows', '-Match', match),
  selection: () => code(),
  text: () => JSON.parse(code('-Whole')),
  showTabBehind: () => until(() => script('tabs', '-Behind') === '', 'No tab is behind another.'),
  showTab: (number) => script('tabs', '-Select', String(number)),
  stopDebugging: () => script('debug', '-Stop'),
  tabNames: () => script('tabs', '-Names').split(/\r?\n/),
  tabs: () => Number(script('tabs')),
  typeAbove: (file, text) => code('-File', file, '-Insert', text),
  turnsWheel: (steps) => script('keys', '-Wheel', String(steps)),
  typeInDiff: (find, replace) => code('-Find', find, '-Replace', replace),
};
