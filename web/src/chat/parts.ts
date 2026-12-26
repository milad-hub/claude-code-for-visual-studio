export interface Part { before: string[]; after: string[] }
type Piece = string[] | Part;

const largest = 250_000;

export const isPart = (piece: Piece): piece is Part => !Array.isArray(piece);

export function table(rows: number, columns: number, score: (row: number, column: number) => number): number[][] {
  const best = Array.from({ length: rows + 1 }, () => new Array<number>(columns + 1).fill(0));
  for (let i = rows - 1; i >= 0; i--)
    for (let j = columns - 1; j >= 0; j--) best[i]![j] = Math.max(score(i, j) + best[i + 1]![j + 1]!, best[i + 1]![j]!, best[i]![j + 1]!);
  return best;
}

function sameEnds(a: string[], b: string[]): [number, number] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return [start, end];
}

function score(old: string, fresh: string): number {
  if (old !== fresh) return 0;
  return /\w/.test(old) ? 4 : 1;
}

function compared(old: string[], fresh: string[]): Piece[] {
  const pieces: Piece[] = [];
  const best = table(old.length, fresh.length, (i, j) => score(old[i]!, fresh[j]!));
  const part = (): Part => {
    const last = pieces.at(-1);
    if (last && isPart(last)) return last;
    const made: Part = { before: [], after: [] };
    pieces.push(made);
    return made;
  };
  let [i, j] = [0, 0];
  while (i < old.length && j < fresh.length) {
    if (old[i] === fresh[j] && score(old[i]!, fresh[j]!) + best[i + 1]![j + 1]! === best[i]![j]!) {
      pieces.push([old[i]!]);
      i++;
      j++;
    } else if (best[i + 1]![j]! >= best[i]![j + 1]!) part().before.push(old[i++]!);
    else part().after.push(fresh[j++]!);
  }
  if (i < old.length) part().before.push(...old.slice(i));
  if (j < fresh.length) part().after.push(...fresh.slice(j));
  return pieces;
}

function merged(pieces: Piece[]): Piece[] {
  const result: Piece[] = [];
  for (const piece of pieces) {
    const last = result.at(-1);
    if (isPart(piece) || !last || isPart(last)) result.push(isPart(piece) ? piece : [...piece]);
    else last.push(...piece);
  }
  return result.filter((piece) => isPart(piece) || piece.length);
}

export function split(before: string, after: string): Piece[] {
  const [a, b] = [before.split('\n'), after.split('\n')];
  const [start, end] = sameEnds(a, b);
  const [old, fresh] = [a.slice(start, a.length - end), b.slice(start, b.length - end)];
  const middle = old.length * fresh.length > largest ? [{ before: old, after: fresh }] : compared(old, fresh);
  return joined(merged([a.slice(0, start), ...middle, a.slice(a.length - end)]));
}

function joined(pieces: Piece[]): Piece[] {
  const result: Piece[] = [];
  for (const [i, piece] of pieces.entries()) {
    const last = result.at(-1);
    const next = pieces[i + 1];
    if (!isPart(piece) && last && isPart(last) && next && isPart(next) && !piece.some((line) => /\w/.test(line))) {
      last.before.push(...piece);
      last.after.push(...piece);
    } else if (isPart(piece) && last && isPart(last)) {
      last.before.push(...piece.before);
      last.after.push(...piece.after);
    } else result.push(isPart(piece) ? { before: [...piece.before], after: [...piece.after] } : piece);
  }
  return result;
}

export function build(pieces: Piece[], taken: boolean[]): string {
  let at = 0;
  const chosen = (piece: Part): string[] => (taken[at++] ? piece.after : piece.before);
  return pieces.flatMap((piece) => (isPart(piece) ? chosen(piece) : piece)).join('\n');
}
