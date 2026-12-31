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

const plan = async ({ path, say, use }, word) => {
  let now = word;
  const show = () => use('ExitPlanMode', { plan: `Write Drink.txt with the word ${now}.`, planFilePath: path('plan.md') });
  let { refused, text } = await show();
  for (; refused; { refused, text } = await show()) now = /(\w+) instead/.exec(refused)[1];
  now = /\(edited by user\)[^]* word (\w+)/.exec(text)?.[1] ?? now;
  await use('Write', { file_path: path('Drink.txt'), content: now });
  return say(`Drink.txt says ${now}.`);
};

const replace = async ({ path, say, use }, from, to, file) => {
  const { refused } = await use('Bash', { command: `sed -i 's/${from}/${to}/' "${path(file)}"`, description: `Replace ${from}` });
  const [, command] = /the user said:\nI changed this command\.[^\n]+\n\n(.+)$/.exec(refused) ?? [];
  if (command) await use('Bash', { command, description: `Replace ${from}` });
  return say(command || !refused ? 'done' : refused);
};

const options = (...labels) => labels.map((label) => ({ label, description: `A little ${label.toLowerCase()}` }));
const askBack = async ({ say, use }) => {
  const questions = [
    { question: 'Tea or coffee?', header: 'Drink', multiSelect: false, options: options('Tea', 'Coffee') },
    { question: 'What goes in it?', header: 'Extras', multiSelect: true, options: options('Milk', 'Sugar', 'Lemon') },
  ];
  const { refused, text } = await use('AskUserQuestion', { questions });
  return say(refused ?? [...text.matchAll(/="([^"]*)"/g)].map(([, answer]) => answer).join(' with '));
};

const delegate = async ({ path, say, use }, name) => {
  const work = async () => ((await use('Write', { file_path: path(name), content: 'tea' })).refused ? 'refused' : 'done');
  const { text } = await use('Agent', { description: `Write ${name}`, prompt: `Write ${name} once.`, subagent_type: 'general-purpose', run_in_background: false }, work);
  return say(`The subagent says: ${text}`);
};

const readVariables = async ({ say, use }) => {
  const stopped = await use('mcp__visual-studio__get_debug_state', {});
  const [, frame] = /#(\d+) (?!\[External Code\])/.exec(stopped.text);
  const { text } = await use('mcp__visual-studio__get_debug_values', { frame: Number(frame) });
  return say(`\`\`\`\n${text}\n\`\`\``);
};

const consult = async ({ say, use }, request, action) => {
  const { text } = await use('mcp__visual-studio__consult', { ...(request && { request }), action, question: 'Is price * 2 the right total?' });
  const [, opinion = text] = /<opinion>\n([^]*)\n<\/opinion>/.exec(text) ?? [];
  return say(`The other AI says: ${opinion}`);
};

const answers = [
  [/<consult_request id="([\w-]+)" action="([\w-]+)">/, consult],
  [/^Fix the total, with help if you want it\.$/, (turn) => consult(turn, '', 'plan')],
  [/^Answer with the single word (\w+)\.$/, ({ say }, word) => say(word)],
  [/^Answer with the single word (\w+)\.\nAnswer with the single word (\w+)\.$/, ({ say }, ...words) => say(words.join(' '))],
  [/^Count until I stop you\.$/, ({ say }) => say('1 2 3', { waits: true })],
  [/^Answer with ok\.$|^My cat is called \w+\. Answer with ok\.$|^Remember the word \w+\. Answer with the two letters ok only\.$/, ({ say }) => say('ok')],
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
  [/^Use sed to replace (\w+) with (\w+) in (\S+)\.$/, replace],
  [/^Raise the prices in (\S+)\.$/, raise],
  [/ Read these lines again\.$/, again],
  [/^Where is the total\?$/, ({ say }) => say('It is in src/Order.cs:3 and `Other.cs`, not in Same.cs or src/Missing.cs:\n\n```csharp\n// one\n// two\n```')],
  [/ How many paths are these\?$/, ({ files, say }) => say(`${files.length} paths.`)],
  [/^What is the last word of /, ({ before, say }) => say(/(\w+)\W*<\/pasted_text>$/.exec(before[0])?.[1] ?? 'There is no text.')],
  [/^Write a commit message for my staged changes in Shop, .*\]$/, ({ before, say }) => say(`\`\`\`\nfeat: change ${/\nStaged:\n(?:\w (\S+)\n)\n/.exec(before[0])?.[1]}\n\`\`\``)],
  [/^(Review|Write (?:tests|documentation comments)) .*(\[@.+?\])$/, ({ say }, what, link) => say(`${what}: ${link}`)],
  [/^Count the letters in (\[@.+?\])$/, ({ files, say }) => say(`Lines ${files[0].from} to ${files[0].to} have letters.`)],
  [/^Explain this output: \[@(.+?), .+\]$/, ({ before, say }, name) => say(/error CS0103/.test(before[0]) ? `${name}: a name is missing.` : `${name}: ${before[0].split('\n').length - 2} rows.`)],
  [/^Build the solution\.$/, async ({ say, use }) => say((await use('mcp__visual-studio__build', {})).text.split('\n')[0])],
  [/^Stop in the middle of this reply\.$/, ({ say }) => say('This reply does not', { crashes: true })],
  [/^Plan a file with the word (\w+)\.$/, plan],
  [/^Make a plan with the single line/, async ({ path, say, use }) => say((await use('ExitPlanMode', { plan: 'Write one word', planFilePath: path('plan.md') })).refused ?? 'done')],
  [/^Ask me what to drink\.$/, askBack],
  [/^Use the AskUserQuestion tool once/, askBack],
  [/^Let a subagent write (\S+)\.$/, delegate],
  [/^Use the Agent tool once,.* to create (\S+) with/, delegate],
  [/^Why did my program stop with (\S+) at \[@([^:\]]+):(\d+)\]\?/, ({ say }, type, name, line) => say(`Line ${line} of ${name} throws a ${type}.`)],
  [/^Read the variables\.$/, readVariables],
  [/^Fill in the form of ([\w-]+)\.$/, async ({ say, use }, name) => say((await use(`mcp__${name}__form`, {})).text)],
  [/^Fix these errors:\n[^]*coffee[^]* \[@prices\.xml:(\d+)\]$/, ({ say }, line) => say(`Line ${line} of prices.xml ends the wrong element.`)],
  [/^Fix this error: error CS0103: The name '(\w+)'/, fix],
];

const sideAnswers = [
  [/What is (\d+) \+ (\d+)\?/, (texts, a, b) => `${Number(a) + Number(b)}`],
  [/^Add (\d+) to your first side answer\.$/, (texts, more, earlier) => `${Number(more) + Number(/^Answer: (\d+)$/m.exec(earlier)?.[1])}`],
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
  const { answer, parts } = find(answers, text.replace(/\n\n<attached_files>\n[^]*?\n<\/attached_files>/, ''));
  return answer({ ...turn, files: attached(text) }, ...parts);
}

export function aside(text, texts) {
  const [question, earlier = ''] = text.split('\n\nNew side question: ').toReversed();
  const { answer, parts } = find(sideAnswers, question);
  return answer(texts, ...parts, earlier);
}
