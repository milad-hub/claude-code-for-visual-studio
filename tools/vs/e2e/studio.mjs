import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { script, sleep } from '../chat.mjs';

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

export const studio = {
  building: () => script('command', '-Building') === 'True',
  askAboutException: () => until(() => JSON.parse(script('exception', '-Click')).shown, 'The exception window has no Ask Claude Code.'),
  command: (name) => script('command', '-Command', name),
  async debug() {
    script('debug', '-Start');
    await until(() => script('debug', '-Mode') === 'stopped', 'The program did not stop.', 60);
  },
  endBrowser(data) {
    const own = `Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -like '*${join(data, 'webview2')}\\*' -and $_.CommandLine -notlike '*--type=*' }`;
    const ended = execFileSync('powershell.exe', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "${own} | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; $_.ProcessId }`], { encoding: 'utf8' }).trim();
    if (!/^\d+$/.test(ended)) throw new Error(`Not one browser was ended: ${ended}`);
  },
  open: (solution) => until(() => script('command', '-Solution', solution), 'The solution did not open.'),
  problem: () => until(() => JSON.parse(script('problem')).text, 'No message with Retry is shown.'),
  proposes: (text) => until(() => code('-Find', text), `The diff does not show ${text}.`),
  retry: () => script('problem', '-Retry'),
  rows: () => script('rows'),
  select: (file, from, to) => code('-File', file, '-From', from, '-To', to),
  selectRow: (match) => script('rows', '-Match', match),
  selection: () => code(),
  stopDebugging: () => script('debug', '-Stop'),
  typeAbove: (file, text) => code('-File', file, '-Insert', text),
  typeInDiff: (find, replace) => code('-Find', find, '-Replace', replace),
};
