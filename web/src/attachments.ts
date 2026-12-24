export interface Embedded { mediaType: string; data: string }
export interface Attachment extends Partial<Embedded> { name: string; path?: string }
export interface Message { text: string; files: Attachment[] }

export const maxEmbedded = 20;
const list = /\s*<attached_files>\n(.*?)\n<\/attached_files>\s*$/s;
const entry = /^\[@(.+)\]: (?:(image|document) (\d+)(?: \("(.+)"\))?|@"(.+)")$/;

export const token = (name: string): string => `[@${name}]`;
export const isPicture = <T extends Partial<Embedded>>(file: T): file is T & Embedded => !!file.data && !!file.mediaType?.startsWith('image/');
const isDocument = <T extends Partial<Embedded>>(file: T): file is T & Embedded => !!file.data && !isPicture(file);
const same = (a: Attachment, b: Attachment): boolean => (a.path || b.path ? a.path === b.path : a.data === b.data);

function free(name: string, files: Attachment[]): string {
  const taken = new Set(files.map((file) => file.name.toLowerCase()));
  const dot = name.lastIndexOf('.');
  const end = dot > 0 ? dot : name.length;
  let next = name;
  for (let i = 2; taken.has(next.toLowerCase()); i++) next = `${name.slice(0, end)} (${i})${name.slice(end)}`;
  return next;
}

export function add(files: Attachment[], file: Attachment): string {
  const known = files.find((other) => same(other, file));
  if (known) return known.name;
  const name = free(file.name, files);
  files.push({ ...file, name });
  return name;
}

export function pieces(text: string, files: Attachment[]): (string | Attachment)[] {
  if (!files.length) return [text];
  const names = files.map((file) => token(file.name).replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'));
  return text.split(new RegExp(`(${names.join('|')})`)).map((part) => files.find((file) => token(file.name) === part) ?? part);
}

export function used(text: string, files: Attachment[]): Attachment[] {
  return [...new Set(pieces(text, files).filter((part) => typeof part !== 'string'))];
}

export function join(...messages: Message[]): Message {
  const files: Attachment[] = [];
  const texts = messages.map((message) => {
    const names = new Map(message.files.map((file) => [file, token(add(files, file))]));
    const parts = pieces(message.text, message.files);
    const loose = message.files.filter((file) => !parts.includes(file)).map((file) => names.get(file));
    return [...loose, parts.map((part) => (typeof part === 'string' ? part : names.get(part))).join('')].filter(Boolean).join(' ');
  });
  return { text: texts.filter(Boolean).join('\n'), files };
}

export function toCli({ text, files }: Message): { text: string; images: Embedded[] } {
  if (!files.length) return { text, images: [] };
  const embedded = files.filter((file) => file.data).slice(0, maxEmbedded);
  const pictures = embedded.filter(isPicture);
  const documents = embedded.filter(isDocument);
  const lines = files.flatMap((file) => {
    const group = isPicture(file) ? pictures : documents;
    const at = (group as Attachment[]).indexOf(file) + 1;
    if (at) return [`${token(file.name)}: ${isPicture(file) ? 'image' : 'document'} ${at}${file.path ? ` ("${file.path}")` : ''}`];
    return file.path ? [`${token(file.name)}: @"${file.path}"`] : [];
  });
  return {
    text: `${text}\n\n<attached_files>\n${lines.join('\n')}\n</attached_files>`,
    images: [...pictures, ...documents].map(({ mediaType, data }) => ({ mediaType, data })),
  };
}

export function fromCli(raw: string, embedded: Embedded[]): Message {
  const files: Attachment[] = [];
  const left = new Set(embedded);
  for (const line of list.exec(raw)?.[1]?.split('\n') ?? []) {
    const [, name, kind, at, near, path] = entry.exec(line) ?? [];
    if (!name) continue;
    const part = kind ? embedded.filter(kind === 'image' ? isPicture : isDocument)[Number(at) - 1] : undefined;
    if (part) left.delete(part);
    files.push({ ...part, name, path: near ?? path });
  }
  for (const part of left) files.push({ ...part, name: free(isPicture(part) ? 'image.png' : 'document.pdf', files) });
  return { text: raw.replace(list, ''), files };
}
