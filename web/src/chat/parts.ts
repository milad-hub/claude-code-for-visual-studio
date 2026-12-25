export interface Part { before: string[]; after: string[] }
export type Piece = string[] | Part;

const largest = 250_000;

export const isPart = (piece: Piece): piece is Part => !Array.isArray(piece);

export function table(rows: number, columns: number, score: (row: number, column: number) => number): number[][] {
  const best = Array.from({ length: rows + 1 }, () => new Array<number>(columns + 1).fill(0));
  for (let i = rows - 1; i >= 0; i--) for (let j = columns - 1; j >= 0; j--) best[i]![j] = Math.max(score(i, j) + best[i + 1]![j + 1]!, best[i + 1]![j]!, best[i]![j + 1]!);
  return best;
}

export function split(before: string, after: string): Piece[] {
  const [a, b] = [before.split('\n'), after.split('\n')];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const pieces: Piece[] = [];
  const same = (line: string): void => {
    const last = pieces.at(-1);
    if (last && !isPart(last)) last.push(line);
    else pieces.push([line]);
  };
  const part = (): Part => {
    const last = pieces.at(-1);
    if (last && isPart(last)) return last;
    const made: Part = { before: [], after: [] };
    pieces.push(made);
    return made;
  };
  a.slice(0, start).forEach(same);
  const [old, fresh] = [a.slice(start, a.length - end), b.slice(start, b.length - end)];
  if (old.length * fresh.length > largest) pieces.push({ before: old, after: fresh });
  else {
    const score = (i: number, j: number): number => (old[i] !== fresh[j] ? 0 : /\w/.test(old[i]!) ? 4 : 1);
    const best = table(old.length, fresh.length, score);
    let [i, j] = [0, 0];
    while (i < old.length || j < fresh.length) {
      if (i < old.length && j < fresh.length && old[i] === fresh[j] && score(i, j) + best[i + 1]![j + 1]! === best[i]![j]!) {
        same(old[i]!);
        i++;
        j++;
      } else if (j >= fresh.length || (i < old.length && best[i + 1]![j]! >= best[i]![j + 1]!)) part().before.push(old[i++]!);
      else part().after.push(fresh[j++]!);
    }
  }
  a.slice(a.length - end).forEach(same);
  return joined(pieces);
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
  return pieces.flatMap((piece) => (!isPart(piece) ? piece : taken[at++] ? piece.after : piece.before)).join('\n');
}
