import { fold } from './command.ts';
import { h } from './dom.ts';
import { languageOf, paint, whenSeen } from './highlight.ts';
import type { CliEvent } from './host.ts';

const maxLines = 400;
const maxPairing = 60;
const maxWords = 400;
const longestCompared = 1000;
const alike = 0.4;
const foldedRows = 10;
const characterWidth = 7.5;

export interface Hunk { oldStart: number; newStart: number; lines: string[] }
interface Line { sign: string; number: string; other: string; text: string; marks: [number, number][] }
type Pair = [Line | undefined, Line | undefined];

export function hunksOf(name: string, input: CliEvent, result?: CliEvent): Hunk[] {
  if (result?.structuredPatch?.length) return result.structuredPatch;
  const lines = (text: unknown, sign: string): string[] => (typeof text === 'string' && text ? text.replace(/\n$/, '').split('\n').map((l) => sign + l) : []);
  if (name === 'Write') return [{ oldStart: 1, newStart: 1, lines: lines(input.content, '+') }];
  if (name === 'MultiEdit') return (input.edits ?? []).map((e: CliEvent) => ({ oldStart: 0, newStart: 0, lines: [...lines(e.old_string, '-'), ...lines(e.new_string, '+')] }));
  if (name === 'Edit') return [{ oldStart: 0, newStart: 0, lines: [...lines(input.old_string, '-'), ...lines(input.new_string, '+')] }];
  return [];
}

export function changeCount(hunks: Hunk[]): { added: number; removed: number } {
  const all = hunks.flatMap((hunk) => hunk.lines);
  return { added: all.filter((l) => l.startsWith('+')).length, removed: all.filter((l) => l.startsWith('-')).length };
}

function linesOf(hunk: Hunk): Line[] {
  let before = hunk.oldStart;
  let after = hunk.newStart;
  const known = hunk.oldStart > 0 || hunk.newStart > 0;
  return hunk.lines.filter((line) => line[0] !== '\\').map((line) => {
    const sign = line[0] ?? ' ';
    const numbers = [sign === '+' ? '' : before++, sign === '-' ? '' : after++].map((n) => (known ? String(n) : ''));
    return { sign, number: numbers[sign === '-' ? 0 : 1]!, other: numbers[0]!, text: line.slice(1), marks: [] };
  });
}

const wordsOf = (text: string): string[] => text.match(/\w+|\s+|[^\w\s]/g) ?? [];

function likeness(first: string[], second: string[]): number {
  const counts = new Map<string, number>();
  for (const word of first) counts.set(word, (counts.get(word) ?? 0) + 1);
  let shared = 0;
  for (const word of second) {
    const left = counts.get(word) ?? 0;
    if (!left) continue;
    shared++;
    counts.set(word, left - 1);
  }
  return first.length + second.length ? (2 * shared) / (first.length + second.length) : 1;
}

function table(rows: number, columns: number, score: (row: number, column: number) => number): number[][] {
  const best = Array.from({ length: rows + 1 }, () => new Array<number>(columns + 1).fill(0));
  for (let i = rows - 1; i >= 0; i--) for (let j = columns - 1; j >= 0; j--) best[i]![j] = Math.max(score(i, j) + best[i + 1]![j + 1]!, best[i + 1]![j]!, best[i]![j + 1]!);
  return best;
}

function markWords(before: Line, after: Line): void {
  const [a, b] = [wordsOf(before.text), wordsOf(after.text)];
  if (a.length > maxWords || b.length > maxWords) return;
  const best = table(a.length, b.length, (i, j) => (a[i] === b[j] ? 1 : 0));
  const add = (line: Line, word: string, at: number): void => {
    if (!word.trim()) return;
    const last = line.marks.at(-1);
    if (last && !line.text.slice(last[1], at).trim()) last[1] = at + word.length;
    else line.marks.push([at, at + word.length]);
  };
  let [i, j, left, right] = [0, 0, 0, 0];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      left += a[i++]!.length;
      right += b[j++]!.length;
    } else if (j >= b.length || (i < a.length && best[i + 1]![j]! >= best[i]![j + 1]!)) {
      add(before, a[i]!, left);
      left += a[i++]!.length;
    } else {
      add(after, b[j]!, right);
      right += b[j++]!.length;
    }
  }
}

function pairUp(removed: Line[], added: Line[]): Pair[] {
  if (!removed.length || !added.length || removed.length > maxPairing || added.length > maxPairing) return Array.from({ length: Math.max(removed.length, added.length) }, (_, i) => [removed[i], added[i]]);
  const [before, after] = [removed, added].map((side) => side.map((line) => wordsOf(line.text.slice(0, longestCompared)).filter((word) => word.trim()))) as [string[][], string[][]];
  const scores = before.map((a) => after.map((b) => likeness(a, b)));
  const score = (i: number, j: number): number => (scores[i]![j]! >= alike ? scores[i]![j]! : 0.001);
  const best = table(removed.length, added.length, score);
  const pairs: Pair[] = [];
  let [i, j] = [0, 0];
  while (i < removed.length && j < added.length) {
    if (score(i, j) + best[i + 1]![j + 1]! >= best[i]![j]!) {
      if (scores[i]![j]! >= alike) markWords(removed[i]!, added[j]!);
      pairs.push([removed[i++], added[j++]]);
    } else if (best[i + 1]![j]! >= best[i]![j + 1]!) pairs.push([removed[i++], undefined]);
    else pairs.push([undefined, added[j++]]);
  }
  while (i < removed.length) pairs.push([removed[i++], undefined]);
  while (j < added.length) pairs.push([undefined, added[j++]]);
  return pairs;
}

function pairsOf(lines: Line[]): Pair[] {
  const pairs: Pair[] = [];
  let removed: Line[] = [];
  let added: Line[] = [];
  const close = (): void => {
    pairs.push(...pairUp(removed, added));
    removed = [];
    added = [];
  };
  for (const line of lines) {
    if (line.sign === '-') {
      if (added.length) close();
      removed.push(line);
    } else if (line.sign === '+') added.push(line);
    else {
      close();
      pairs.push([line, line]);
    }
  }
  close();
  return pairs;
}

function markText(el: HTMLElement, marks: [number, number][]): void {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const texts: { node: Text; at: number }[] = [];
  let at = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    texts.push({ node, at });
    at += node.length;
  }
  for (const { node, at: start } of texts) {
    for (const [from, to] of marks.toReversed()) {
      const [first, last] = [Math.max(from - start, 0), Math.min(to - start, node.length)];
      if (first >= last) continue;
      const range = document.createRange();
      range.setStart(node, first);
      range.setEnd(node, last);
      range.surroundContents(h('mark', {}));
    }
  }
}

export interface DiffOptions { later?: boolean; width?: number; split?: boolean }

export function diff(hunks: Hunk[], path?: string, { later = false, width = 0, split = false }: DiffOptions = {}): HTMLElement {
  const language = languageOf(path);
  const fresh = hunks.length === 1 && hunks[0]!.oldStart <= 1 && hunks[0]!.newStart === 1 && hunks[0]!.lines.every((line) => line[0] === '+');
  const { added, removed } = changeCount(hunks);
  const halves = split && added > 0 && removed > 0;
  const lines = hunks.map(linesOf);
  const pairs = lines.flatMap(pairsOf);
  const waiting: (() => void)[] = [];
  let painting = !later;
  const draw = (line: Line | undefined, number = line?.number): HTMLElement => {
    if (!line) return h('div', { class: 'gap' });
    const code = h('span', { class: 'code-line' }, line.text);
    const colour = (): void => {
      paint(code, line.text, language);
      if (line.marks.length) markText(code, line.marks);
    };
    if (painting) colour();
    else waiting.push(colour);
    return h('div', { class: line.sign === '+' ? 'add' : line.sign === '-' ? 'del' : 'same' }, h('span', { class: 'line-number' }, number), h('span', { class: 'sign' }, line.sign), code);
  };
  const columns = Math.max(20, Math.floor((halves ? width / 2 : width) / characterWidth) - 12);
  const height = (line?: Line): number => (line && (!halves || line.sign !== ' ') ? Math.max(1, Math.ceil(line.text.length / columns)) : 1);
  const head = (heights: number[]): number => {
    let rows = 0;
    const end = heights.findIndex((rowsHere) => (rows += rowsHere) > foldedRows);
    return end < 0 ? heights.length : Math.max(1, end);
  };
  const box = h('div', { class: `diff${fresh ? ' fresh' : ''}${halves ? ' split' : ''}${width ? ' folds' : ''}` });
  if (halves) box.append(...fold(pairs, head(pairs.map(([a, b]) => Math.max(height(a), height(b)))), 0, ([a, b]) => h('div', { class: 'pair' }, draw(a, a?.other), draw(b))));
  else {
    const all = lines.flat();
    box.append(...fold(all, width ? head(all.map(height)) : maxLines, 0, (line) => draw(line)));
  }
  if (later) whenSeen(box, () => {
    painting = true;
    waiting.splice(0).forEach((colour) => colour());
  });
  return box;
}

const plain = (path: string): string => path.replace(/[\\/]+/g, '\\').replace(/\\$/, '');

export function relativePath(path: string, root: string): string {
  const [full, base] = [plain(path), plain(root)];
  return base && `${full}\\`.toLowerCase().startsWith(`${base}\\`.toLowerCase()) ? full.slice(base.length + 1) : full;
}

export function folderOf(path: string, root: string): string {
  return relativePath(plain(path).replace(/(?:^|\\)[^\\]*$/, ''), root);
}
