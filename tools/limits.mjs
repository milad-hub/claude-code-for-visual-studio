import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const list = fileURLToPath(new URL('limits.json', import.meta.url));
const longest = 160;
const counted = ['complexity', 'max-depth', 'no-nested-ternary'];
const code = /\.(?:cs|ts|mjs|css|html|csproj|props)$/;
const shipped = /^(?:src\/.*\.cs|web\/src\/.*\.ts)$/;
const data = /^web\/src\/character\/(?:acts|holidays|occasions|pastimes)\.ts$|\/GlobalSuppressions\.cs$/;
const text = /(?<=(?:^|[(=,:!&|?[{;>]|return)\s*)\/(?![*])(?:[^/\\[\n]|\\.|\[(?:[^\]\\]|\\.)+\])+\/[a-z]*|(["'`])(?:(?!\1)[^\\]|\\.)*\1/g;
const comment = /(?:^|[\s;{}(),])(?:\/[/]|\/[*])|<!-[-]/;
const silenced = /SuppressMessage\(|#pragma warning disable|@ts-(?:ignore|expect-error|nocheck)|(?:oxlint|eslint)-disable/;

export const isLong = (line) => line.length > longest;

export function hasComment(line) {
  return comment.test(line.replace(text, '""'));
}

export function compare(found, allowed) {
  const problems = [];
  for (const rule of new Set([...Object.keys(found), ...Object.keys(allowed)]))
    for (const file of new Set([...Object.keys(found[rule] ?? {}), ...Object.keys(allowed[rule] ?? {})])) {
      const counts = { found: found[rule]?.[file] ?? 0, allowed: allowed[rule]?.[file] ?? 0 };
      if (counts.found !== counts.allowed) problems.push({ rule, file, ...counts });
    }
  return problems;
}

function lint() {
  const linter = `${root}web/node_modules/oxlint/bin/oxlint`;
  const run = spawnSync(process.execPath, [linter, '-c', 'web/.oxlintrc.json', '--format', 'json', 'web/src', 'web/demo', 'web/test', 'web/build.mjs', 'tools'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 });
  if (!run.stdout.startsWith('{')) throw new Error(run.stdout + run.stderr);
  return JSON.parse(run.stdout).diagnostics.map(({ code: rule, message, filename, labels }) => ({
    rule: /\((.+)\)/.exec(rule)?.[1] ?? rule,
    file: filename.replaceAll('\\', '/'),
    line: labels[0]?.span.line ?? 1,
    message,
  }));
}

function readLines() {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\n');
  const findings = [];
  for (const file of files.filter((name) => code.test(name) && existsSync(root + name)))
    for (const [index, line] of readFileSync(root + file, 'utf8').split(/\r?\n/).entries()) {
      const add = (rule, message) => findings.push({ rule, file, line: index + 1, message });
      if (hasComment(line)) add('comment', 'Names carry the meaning, not comments.');
      if (shipped.test(file) && !data.test(file) && isLong(line)) add('long-line', `The line has more than ${longest} characters.`);
      if (silenced.test(line) && !file.startsWith('tools/limits')) add('silenced', 'A checker is switched off here.');
    }
  return findings;
}

function count(findings) {
  const counts = {};
  for (const { rule, file } of findings) {
    counts[rule] ??= {};
    counts[rule][file] = (counts[rule][file] ?? 0) + 1;
  }
  return counts;
}

function lower(found, allowed) {
  const lowered = {};
  for (const [rule, files] of Object.entries(allowed))
    for (const [file, limit] of Object.entries(files)) {
      const left = Math.min(limit, found[rule]?.[file] ?? 0);
      if (left) (lowered[rule] ??= {})[file] = left;
    }
  return lowered;
}

function main() {
  const findings = [...lint(), ...readLines()];
  const listed = findings.filter(({ rule }) => [...counted, 'long-line', 'silenced'].includes(rule));
  const never = findings.filter((finding) => !listed.includes(finding));
  const found = count(listed);
  let allowed = JSON.parse(readFileSync(list, 'utf8'));
  if (process.argv.includes('--lower')) {
    allowed = lower(found, allowed);
    writeFileSync(list, `${JSON.stringify(allowed, null, 2)}\n`);
  }
  for (const { rule, file, line, message } of never) console.log(`${file}:${line} ${rule}: ${message}`);
  const problems = compare(found, allowed);
  for (const { rule, file, found: now, allowed: limit } of problems) {
    if (now < limit) console.log(`${file} ${rule}: ${now} left of ${limit}. Run node tools/limits.mjs --lower.`);
    else console.log(`${file} ${rule}: ${now}, at most ${limit} allowed. ${places(listed, rule, file)}`);
  }
  const total = Object.values(allowed).flatMap((files) => Object.values(files)).reduce((sum, n) => sum + n, 0);
  console.log(`${never.length + problems.length} problems, ${total} old exceptions left`);
  process.exitCode = never.length + problems.length ? 1 : 0;
}

const places = (findings, rule, file) => `Lines ${findings.filter((f) => f.rule === rule && f.file === file).map((f) => f.line).join(', ')}.`;

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
