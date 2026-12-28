import { pieces, token, used, type Attachment, type Message } from './attachments.ts';

export interface Draft extends Message { cursor: number }
interface Reduced extends Message { reread: string[]; lost: boolean }
interface Kept extends Reduced { owner: string; time: number; cursor: number }

const delay = 300;
const roomForTexts = 1_000_000;
const longest = 30 * 86_400_000;
const draftKey = (folder: string, session: string): string => `draft:${folder.toLowerCase()}|${session}`;
const lastKey = (folder: string): string => `last:${folder.toLowerCase()}`;

export function reduce(message: Message, room = roomForTexts): Reduced {
  const files = used(message.text, message.files);
  const fits = files.reduce((all, { text = '' }) => all + text.length, 0) <= room;
  const gone = files.filter((file) => !file.path && !(fits && file.text));
  const left = files.filter((file) => !gone.includes(file));
  const said = (part: Attachment): string => (gone.includes(part) ? '' : token(part.name));
  const text = pieces(message.text, message.files).map((part) => (typeof part === 'string' ? part : said(part))).join('');
  return {
    text: gone.length ? text.trim() : text,
    files: left.map(({ name, path, from, to, text: pasted }) => (pasted ? { name, text: pasted } : { name, path, ...(from ? { from, to } : {}) })),
    reread: left.filter((file) => file.data).map((file) => file.path!),
    lost: gone.length > 0,
  };
}

function read(key: string): Kept | null {
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? 'null');
    return typeof kept?.text === 'string' && Array.isArray(kept.files) && Array.isArray(kept.reread) ? kept : null;
  } catch {
    return null;
  }
}

function timeOf(key: string): number {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')?.time;
  } catch {
    return 0;
  }
}

export function tidy(): void {
  const now = Date.now();
  for (const key of Object.keys(localStorage).filter((name) => name.startsWith('past:'))) if (!(now - timeOf(key) < longest)) localStorage.removeItem(key);
  for (const key of Object.keys(localStorage).filter((name) => name.startsWith('draft:'))) {
    const kept: (Kept & { session?: string }) | null = read(key);
    if (key.includes('|')) {
      if (!kept || now - kept.time > longest) localStorage.removeItem(key);
      continue;
    }
    localStorage.removeItem(key);
    const place = `${key}|${kept?.session ?? ''}`;
    if (kept && !read(place)) localStorage.setItem(place, JSON.stringify({ ...kept, time: now, cursor: kept.text.length }));
  }
}

const isFree = (owner: string): Promise<boolean> => navigator.locks.request(owner, { ifAvailable: true }, (lock) => !!lock);

export class DraftKeeper {
  private readonly owner = crypto.randomUUID();
  private readonly pictures = new Map<string, { time: number; draft: Draft }>();
  private timer?: number;
  private key = '';

  constructor() {
    tidy();
    void navigator.locks.request(this.owner, () => new Promise(() => {}));
  }

  holds(folder: string, session: string): boolean {
    return this.key === draftKey(folder, session);
  }

  has(folder: string, session: string): boolean {
    return !!read(draftKey(folder, session));
  }

  save(folder: string, session: string, draft: Draft): void {
    this.move(draftKey(folder, session));
    this.timer = window.setTimeout(() => this.write(draft, this.owner), delay);
  }

  leave(draft: Draft): boolean {
    clearTimeout(this.timer);
    if (!this.key) return false;
    this.write(draft, '');
    this.key = '';
    return true;
  }

  async take(folder: string, session: string): Promise<(Reduced & Draft) | null> {
    const key = draftKey(folder, session);
    this.move(key);
    const kept = read(key);
    if (!kept || (kept.owner && !(await isFree(kept.owner))) || this.key !== key) return null;
    localStorage.setItem(key, JSON.stringify({ ...kept, owner: this.owner }));
    const whole = this.pictures.get(key);
    return whole?.time === kept.time ? { ...whole.draft, reread: [], lost: false } : kept;
  }

  forget(folder: string, sessions: string[]): void {
    for (const key of sessions.map((session) => draftKey(folder, session))) if (key !== this.key) localStorage.removeItem(key);
  }

  private move(key: string): void {
    clearTimeout(this.timer);
    if (this.key && this.key !== key) this.drop();
    this.key = key;
  }

  private drop(): void {
    if (read(this.key)?.owner === this.owner) localStorage.removeItem(this.key);
  }

  private write(draft: Draft, owner: string): void {
    let kept = reduce(draft);
    if (!kept.text.trim() && !kept.lost) return this.drop();
    const time = Date.now();
    const store = (): void => localStorage.setItem(this.key, JSON.stringify({ ...kept, owner, time, cursor: draft.cursor }));
    try {
      store();
    } catch {
      kept = reduce(draft, 0);
      store();
    }
    if (!owner && kept.lost) this.pictures.set(this.key, { time, draft });
  }
}

export const lastSession = (folder: string): string => localStorage.getItem(lastKey(folder)) ?? '';
export const rememberSession = (folder: string, id: string): void => localStorage.setItem(lastKey(folder), id);

let release: (() => void) | undefined;

export function onlyChat(folder: string): Promise<boolean> {
  release?.();
  release = undefined;
  return new Promise((resolve) => {
    void navigator.locks.request(`chat:${folder.toLowerCase()}`, { ifAvailable: true }, (lock) => {
      resolve(!!lock);
      return lock ? new Promise<void>((done) => (release = done)) : undefined;
    });
  });
}
