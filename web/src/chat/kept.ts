import { pieces, token, used, type Attachment, type Message } from './attachments.ts';

interface Kept { owner: string; session: string; text: string; files: Attachment[]; reread: string[]; lost: boolean }

const delay = 300;
const draftKey = (folder: string): string => `draft:${folder.toLowerCase()}`;
const lastKey = (folder: string): string => `last:${folder.toLowerCase()}`;

export function reduce(message: Message): Pick<Kept, 'text' | 'files' | 'reread' | 'lost'> {
  const files = used(message.text, message.files);
  const gone = files.filter((file) => !file.path);
  const left = files.filter((file) => file.path);
  const said = (part: Attachment): string => (gone.includes(part) ? '' : token(part.name));
  const text = pieces(message.text, message.files).map((part) => (typeof part === 'string' ? part : said(part))).join('');
  return {
    text: gone.length ? text.trim() : text,
    files: left.map(({ name, path, from, to }) => ({ name, path, ...(from ? { from, to } : {}) })),
    reread: left.filter((file) => file.data).map((file) => file.path!),
    lost: gone.length > 0,
  };
}

export function readKept(folder: string): Kept | null {
  try {
    const kept = JSON.parse(localStorage.getItem(draftKey(folder)) ?? 'null');
    return typeof kept?.text === 'string' && Array.isArray(kept.files) && Array.isArray(kept.reread) ? kept : null;
  } catch {
    return null;
  }
}

export class DraftKeeper {
  private readonly owner = crypto.randomUUID();
  private timer?: number;

  save(folder: string, session: string, message: Message): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      const kept = reduce(message);
      if (kept.text.trim() || kept.lost) localStorage.setItem(draftKey(folder), JSON.stringify({ owner: this.owner, session, ...kept }));
      else if (readKept(folder)?.owner === this.owner) localStorage.removeItem(draftKey(folder));
    }, delay);
  }

  forget(folder: string, sessions: string[]): void {
    const kept = readKept(folder);
    if (kept?.session && sessions.includes(kept.session) && kept.owner !== this.owner) localStorage.removeItem(draftKey(folder));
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
