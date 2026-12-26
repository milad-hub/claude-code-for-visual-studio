const change = async ({ path, say, use }, name, from, to, files) => {
  let now = '';
  for (const file of files.split(' and ')) {
    await use('Read', { file_path: path(file) });
    const { refused } = await use('Edit', { replace_all: false, file_path: path(file), old_string: `${name} = ${from}`, new_string: `${name} = ${to}` });
    if (refused) return say(`Nothing was changed: ${refused}`);
    now = new RegExp(`${name} = (\\w+)`).exec((await use('Read', { file_path: path(file) })).text)?.[1];
  }
  return say(`${name} is now ${now}.`);
};

const raise = async ({ path, say, use }, file) => {
  const { text } = await use('Read', { file_path: path(file) });
  const old = text.split('\n').map((line) => line.replace(/^\d+\t/, '')).filter((line) => / = \d+;/.test(line));
  const now = old.map((line, i) => (i % 2 ? line : line.replace(/(\d+);/, '$10;')));
  await use('Edit', { replace_all: false, file_path: path(file), old_string: old.join('\n'), new_string: now.join('\n') });
  return say('done');
};

const again = async ({ files, say, use }) => {
  const [{ from, path, to = from }] = files;
  const { text } = await use('Read', { file_path: path });
  const name = path.split(/[\\/]/).at(-1);
  await say(`Lines ${from} to ${to} of [${name}:${from}](${name}#L${from}) are:\n\n\`\`\`\n${text.split('\n').slice(from - 1, to).join('\n').replace(/^\d+\t/gm, '')}\n\`\`\``);
};

const fix = async ({ files, say, use }, name) => {
  await use('Read', { file_path: files[0].path });
  await use('Edit', { replace_all: false, file_path: files[0].path, old_string: name, new_string: '2' });
  await say(`${name} is gone.`);
};

const answers = [
  [/^Answer with the single word (\w+)\.$/, ({ say }, word) => say(word)],
  [/^Answer with the single word (\w+)\.\nAnswer with the single word (\w+)\.$/, ({ say }, ...words) => say(words.join(' '))],
  [/^Count until I stop you\.$/, ({ say }) => say('1 2 3', { waits: true })],
  [/^Answer with ok\.$|^My cat is called \w+\. Answer with ok\.$|^Remember the word \w+\. Answer ok\.$/, ({ say }) => say('ok')],
  [/^Which word should you remember\?/, ({ say, texts }) => say(texts.map((text) => /^Remember the word (\w+)/.exec(text)?.[1]).findLast(Boolean) ?? 'I do not know.')],
  [/^Write the numbers from 1 to (\d+), one per line/, ({ say }, last) => say(Array.from({ length: Number(last) }, (_, i) => i + 1).join('\n'))],
  [
    /^Use the Write tool once to create (\S+) with exactly this text: (\w+)\./,
    async ({ path, say, use }, name, content) => {
      const { refused } = await use('Write', { file_path: path(name), content });
      await say(refused ? `The file was not written: ${refused}` : 'done');
    },
  ],
  [
    /^Read (\S+) with the Read tool once\. Answer with its word only\.$/,
    async ({ path, say, use }, name) => say((await use('Read', { file_path: path(name) })).text.replace(/^\d+\t/gm, '').trim()),
  ],
  [
    /^Run `([^`]+)` once in the Bash tool\. If it is refused, answer with the code word/,
    async ({ say, use }, command) => say(/code (\w+)/.exec((await use('Bash', { command })).refused)?.[1] ?? 'It was not refused.'),
  ],
  [
    /^Call get_errors once\. Answer with the error code only\.$/,
    async ({ say, use }) => say(/\b[A-Z]{2,}\d+/.exec((await use('mcp__visual-studio__get_errors', {})).text)?.[0] ?? 'There is no error code.'),
  ],
  [/^Change (\w+) from (\d+) to (\d+) in (.+)\.$/, change],
  [/^Raise the prices in (\S+)\.$/, raise],
  [/ Read these lines again\.$/, again],
  [/^Build the solution\.$/, async ({ say, use }) => say((await use('mcp__visual-studio__build', {})).text.split('\n')[0])],
  [/^Fix this error: error CS0103: The name '(\w+)'/, fix],
];

const sideAnswers = [
  [/What is (\d+) \+ (\d+)\?/, (texts, a, b) => `${Number(a) + Number(b)}`],
  [/What is my cat called\?/, (texts) => texts.map((text) => /^My cat is called (\w+)/.exec(text)?.[1]).findLast(Boolean) ?? 'I do not know.'],
];

const find = (list, text) => {
  for (const [pattern, answer] of list) {
    const match = pattern.exec(text);
    if (match) return { answer, parts: match.slice(1) };
  }
  throw new Error(`there is no answer for: ${text}`);
};

const attached = (text) =>
  [...text.matchAll(/^\[@[^\]]+\]: @"(.+?)(?:#L(\d+)(?:-(\d+))?)?"$/gm)].map(([, path, from, to]) => ({ path, from: Number(from), to: to && Number(to) }));

export function play(text, turn) {
  const { answer, parts } = find(answers, text.split('\n\n<attached_files>')[0]);
  return answer({ ...turn, files: attached(text) }, ...parts);
}

export function aside(text, texts) {
  const { answer, parts } = find(sideAnswers, text);
  return answer(texts, ...parts);
}
