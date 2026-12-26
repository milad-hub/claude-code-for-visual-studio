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
  command: (name) => script('command', '-Command', name),
  proposes: (text) => until(() => code('-Find', text), `The diff does not show ${text}.`),
  rows: () => script('rows'),
  select: (file, from, to) => code('-File', file, '-From', from, '-To', to),
  selectRow: (match) => script('rows', '-Match', match),
  selection: () => code(),
  typeAbove: (file, text) => code('-File', file, '-Insert', text),
  typeInDiff: (find, replace) => code('-Find', find, '-Replace', replace),
};
