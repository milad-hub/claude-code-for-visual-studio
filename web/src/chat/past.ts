import { type Message } from './attachments.ts';
import { reduce } from './kept.ts';

export interface Past extends Message { reread?: string[] }

const most = 30;
const longest = 4000;
const keyOf = (folder: string): string => `past:${folder.toLowerCase()}`;

export function pastOf(folder: string): Past[] {
  try {
    const { items } = JSON.parse(localStorage.getItem(keyOf(folder)) ?? 'null') ?? {};
    return Array.isArray(items) ? items.filter((item) => typeof item?.text === 'string' && Array.isArray(item.files)) : [];
  } catch {
    return [];
  }
}

export function keepPast(folder: string, message: Message): void {
  const { text, files, reread } = reduce(message, longest);
  if (!text || text.length > longest) return;
  const items = [{ text, files, reread }, ...pastOf(folder).filter((item) => item.text !== text)].slice(0, most);
  try {
    localStorage.setItem(keyOf(folder), JSON.stringify({ time: Date.now(), items }));
  } catch {}
}

export class PastPrompts {
  private at = -1;
  private list: Past[] = [];
  private typed: Past = { text: '', files: [] };

  step(back: boolean, now: Message, cursor: number, prompts: () => Past[]): Past | null {
    const going = this.at >= 0 && this.list[this.at]?.text === now.text;
    if (cursor !== 0 && !(going && cursor === now.text.length)) return null;
    if (!going) {
      if (!back) return null;
      this.at = -1;
      this.typed = now;
      this.list = prompts().filter(({ text }, i, all) => text && text !== now.text && all.findIndex((other) => other.text === text) === i);
    }
    const next = this.at + (back ? 1 : -1);
    if (next >= this.list.length) return null;
    this.at = next;
    return this.list[next] ?? this.typed;
  }
}
