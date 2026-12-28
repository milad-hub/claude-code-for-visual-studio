export const most = 1000;
export const wall = '\u0000';

export function matches(text: string, query: string): [number, number][] {
  const words = query.trim().split(/\s+/).filter(Boolean).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return [];
  const found: [number, number][] = [];
  for (const match of text.matchAll(new RegExp(words.join('\\s+'), 'gi'))) {
    found.push([match.index, match.index + match[0].length]);
    if (found.length === most) break;
  }
  return found;
}
