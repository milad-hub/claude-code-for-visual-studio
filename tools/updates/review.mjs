import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = 'https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md';
const tracking = fileURLToPath(new URL('../../docs/claude-code-tracking.md', import.meta.url));
const topics = /stream-json|\bSDK\b|`claude -p`|`-p`|permission|\bhooks?\b|\bmodels?\b|\beffort\b|slash command|\bsessions?\b/i;
const elsewhere = /^(Self-hosted runner|Remote Control|Mods|macOS|Linux)\b|^\[/;
const maxIssue = 60_000;

export const compare = (a, b) => {
  const [x, y] = [a, b].map((version) => version.split('.').map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

export function parse(text) {
  const releases = [];
  for (const line of text.split(/\r?\n/)) {
    const version = line.match(/^## (\d+\.\d+\.\d+)$/)?.[1];
    if (version) releases.push({ version, lines: [] });
    else if (releases.length && line.startsWith('- ')) releases.at(-1).lines.push(line.slice(2));
    else if (line.trim() && line !== '# Changelog') throw new Error(`The changelog has a new layout: ${line.slice(0, 80)}`);
  }
  if (!releases.length) throw new Error('The changelog has a new layout: no versions found.');
  return releases;
}

export function reviewed(text) {
  const version = text.match(/^\| Changelog \| (\d+\.\d+\.\d+) \|/m)?.[1];
  if (!version) throw new Error('The tracking file does not say which changelog version was reviewed.');
  return version;
}

export function report(releases, since) {
  if (!releases.some(({ version }) => version === since)) throw new Error(`${since} is not in the changelog.`);
  const fresh = releases.filter(({ version }) => compare(version, since) > 0).sort((a, b) => compare(b.version, a.version));
  const lines = fresh.flatMap(({ version, lines }) => lines.map((line) => ({ version, line })));
  const fixesLast = (list) => [...list.filter(({ line }) => !line.startsWith('Fixed')), ...list.filter(({ line }) => line.startsWith('Fixed'))].map(({ version, line }) => `${version} ${line}`);
  const panel = lines.filter(({ line }) => line.startsWith('[VSCode] ')).map(({ version, line }) => ({ version, line: line.slice(9) }));
  const cli = lines.filter(({ line }) => !elsewhere.test(line) && topics.test(line));
  return {
    since,
    to: fresh[0]?.version ?? since,
    releases: fresh.length,
    empty: fresh.filter(({ lines }) => !lines.length).map(({ version }) => version),
    panel: fixesLast(panel),
    cli: fixesLast(cli),
    rest: lines.length - panel.length - cli.length,
  };
}

export function manifestChanges(before, after) {
  const names = ({ contributes }) => ({
    setting: [contributes.configuration].flat().flatMap((group) => Object.keys(group.properties ?? {})),
    command: contributes.commands.map(({ command }) => command),
  });
  const [old, now] = [names(before), names(after)];
  return ['setting', 'command'].flatMap((kind) => [
    ...now[kind].filter((name) => !old[kind].includes(name)).map((name) => `${kind} added: ${name}`),
    ...old[kind].filter((name) => !now[kind].includes(name)).map((name) => `${kind} removed: ${name}`),
  ]);
}

export function print(found) {
  return [
    `Claude Code after ${found.since}, up to ${found.to}: ${found.releases} releases`,
    ...(found.empty.length ? [`Without any notes: ${found.empty.join(', ')}`] : []),
    '',
    `VS Code extension (${found.panel.length})`,
    ...found.panel,
    '',
    `CLI, may matter here (${found.cli.length})`,
    ...found.cli,
    '',
    `Other lines: ${found.rest}`,
  ].join('\n');
}

export function issue(found) {
  const text = print(found);
  const cut = text.length > maxIssue ? `${text.slice(0, maxIssue)}\n(cut, run tools/updates/review.mjs for the rest)` : text;
  const longest = Math.max(2, ...(cut.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  return `Give each relevant change a state in \`docs/claude-code-tracking.md\`, then raise the reviewed version there.\n\n${fence}text\n${cut}\n${fence}\n`;
}

function installed() {
  const folder = join(homedir(), '.vscode', 'extensions');
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .map((name) => ({ version: name.match(/^anthropic\.claude-code-(\d+\.\d+\.\d+)/)?.[1], file: join(folder, name, 'package.json') }))
    .filter(({ version, file }) => version && existsSync(file))
    .sort((a, b) => compare(a.version, b.version));
}

function settings(since) {
  const all = installed();
  const [before, after] = [all.find(({ version }) => version === since), all.at(-1)];
  if (!before || before === after) return `Settings and commands not compared: VS Code needs ${since} and a newer version installed.`;
  const read = ({ file }) => JSON.parse(readFileSync(file, 'utf8'));
  return [`Settings and commands, ${before.version} to ${after.version}`, ...(manifestChanges(read(before), read(after)).join('\n') || 'no change').split('\n')].join('\n');
}

async function main([option, file]) {
  if (option && (option !== '--issue' || !file)) throw new Error('Use: node tools/updates/review.mjs [--issue <file>]');
  const since = reviewed(readFileSync(tracking, 'utf8'));
  const response = await fetch(source, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`The changelog could not be read: ${response.status}`);
  const found = report(parse(await response.text()), since);
  if (!found.releases) return console.log(`Nothing new after ${since}.`);
  if (option) {
    writeFileSync(file, issue(found));
    return console.log(`Claude Code ${found.to}: ${found.releases} releases to review`);
  }
  console.log(`${print(found)}\n\n${settings(since)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
