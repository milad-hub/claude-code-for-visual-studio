import { fold } from './command.ts';
import { h, visible } from '../ui/dom.ts';
import { languageOf, paint, whenSeen } from '../ui/highlight.ts';
import type { CliEvent } from '../host.ts';
import { table } from './parts.ts';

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

function signedLines(text: unknown, sign: string): string[] {
  if (typeof text !== 'string' || !text) return [];
  return text.replace(/\n$/, '').split('\n').map((line) => sign + line);
}

const replaced = (edit: CliEvent): Hunk => ({
  oldStart: 0,
  newStart: 0,
  lines: [...signedLines(edit.old_string, '-'), ...signedLines(edit.new_string, '+')],
});

export function hunksOf(name: string, input: CliEvent, result?: CliEvent): Hunk[] {
  if (result?.structuredPatch?.length) return result.structuredPatch;
  if (name === 'Write') return [{ oldStart: 1, newStart: 1, lines: signedLines(input.content, '+') }];
  if (name === 'MultiEdit') return (input.edits ?? []).map(replaced);
  if (name === 'Edit') return [replaced(input)];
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
    return { sign, number: numbers[sign === '-' ? 0 : 1]!, other: numbers[0]!, text: visible(line.slice(1)), marks: [] };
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
  if (!removed.length || !added.length || removed.length > maxPairing || added.length > maxPairing)
    return Array.from({ length: Math.max(removed.length, added.length) }, (_, i) => [removed[i], added[i]]);
  const words = (line: Line): string[] => wordsOf(line.text.slice(0, longestCompared)).filter((word) => word.trim());
  const after = added.map(words);
  const scores = removed.map(words).map((a) => after.map((b) => likeness(a, b)));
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

interface DiffOptions { later?: boolean; width?: number; split?: boolean; wrap?: (row: HTMLElement, line: number) => HTMLElement }

const lineClasses: Record<string, string> = { '+': 'add', '-': 'del' };

function isNewFile(hunks: Hunk[]): boolean {
  const [hunk, ...others] = hunks;
  return !!hunk && !others.length && hunk.oldStart <= 1 && hunk.newStart === 1 && hunk.lines.every((line) => line[0] === '+');
}

function rowsToShow(heights: number[]): number {
  let rows = 0;
  const end = heights.findIndex((height) => (rows += height) > foldedRows);
  return end < 0 ? heights.length : Math.max(1, end);
}

export function diff(hunks: Hunk[], path?: string, { later = false, width = 0, split = false, wrap }: DiffOptions = {}): HTMLElement {
  const language = languageOf(path);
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
    const look = lineClasses[line.sign] ?? 'same';
    return h('div', { class: look }, h('span', { class: 'line-number' }, number), h('span', { class: 'sign' }, line.sign), code);
  };
  const columns = Math.max(20, Math.floor((halves ? width / 2 : width) / characterWidth) - 12);
  const height = (line?: Line): number => (line && (!halves || line.sign !== ' ') ? Math.max(1, Math.ceil(line.text.length / columns)) : 1);
  const box = h('div', { class: `diff${!wrap && isNewFile(hunks) ? ' fresh' : ''}${halves ? ' split' : ''}${width ? ' folds' : ''}` });
  if (halves) {
    const shown = rowsToShow(pairs.map(([a, b]) => Math.max(height(a), height(b))));
    box.append(...fold(pairs, shown, 0, ([a, b]) => h('div', { class: 'pair' }, draw(a, a?.other), draw(b))));
  } else {
    const all = lines.flat();
    box.append(...fold(all, width ? rowsToShow(all.map(height)) : maxLines, 0, (line, i) => (wrap ? wrap(draw(line), i) : draw(line))));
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
