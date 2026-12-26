const answers = [
  [/^Answer with the single word (\w+)\.$/, ({ say }, word) => say(word)],
  [/^Answer with ok\.$/, ({ say }) => say('ok')],
  [/^Remember the word \w+\. Answer ok\.$/, ({ say }) => say('ok')],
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
];

const sideAnswers = [[/^What is (\d+) \+ (\d+)\?/, (a, b) => `${Number(a) + Number(b)}`]];

const find = (list, text) => {
  for (const [pattern, answer] of list) {
    const match = pattern.exec(text);
    if (match) return { answer, parts: match.slice(1) };
  }
  throw new Error(`there is no answer for: ${text}`);
};

export function play(text, turn) {
  const { answer, parts } = find(answers, text);
  return answer(turn, ...parts);
}

export function aside(text) {
  const { answer, parts } = find(sideAnswers, text);
  return answer(...parts);
}
