export interface Embedded { mediaType: string; data: string }
export interface Attachment extends Partial<Embedded> { name: string; path?: string; from?: number; to?: number; text?: string }
export interface Message { text: string; files: Attachment[] }

export const maxEmbedded = 20;
const longText = 2000;
const manyLines = 40;
const list = /\s*<attached_files>\n(.*?)\n<\/attached_files>\s*$/s;
const entry = /^\[@(.+)\]: (?:(image|document) (\d+)(?: \("(.+)"\))?|@"(.+)"|pasted text (\d+))$/;
const pastedBlock = /^<pasted_text name="[^"]*">\n(.*)\n<\/pasted_text>$/s;

export const token = (name: string): string => `[@${name}]`;
export const inert = (text: string): string => text.replace(/(^|[^\x21-\x7e])(@+)(?=[^\s@])/g, '$1$2 ');
export const isPicture = <T extends Partial<Embedded>>(file: T): file is T & Embedded => !!file.data && !!file.mediaType?.startsWith('image/');
const isDocument = <T extends Partial<Embedded>>(file: T): file is T & Embedded => !!file.data && !isPicture(file);
const samePlace = (a: Attachment, b: Attachment): boolean => a.path === b.path && a.from === b.from && a.to === b.to;
const same = (a: Attachment, b: Attachment): boolean => (a.path || b.path ? samePlace(a, b) : a.data === b.data && a.text === b.text);
const lines = ({ from, to }: Attachment): string => (from ? `${from}${to === from ? '' : `-${to}`}` : '');

const lineCount = (text: string): number => text.replace(/\n$/, '').split('\n').length;

export const isLong = (text: string): boolean => text.length > longText || lineCount(text) > manyLines;

export function pastedText(text: string): Attachment {
  const count = lineCount(text);
  const size = count > 1 ? `${count.toLocaleString('en')} lines` : `${text.length.toLocaleString('en')} characters`;
  return { name: `Pasted text, ${size}`, text };
}

const plainName = (name: string): string => name.replace(/["[\]\s]+/g, ' ').trim();

export const gitText = ({ name, text }: { name: string; text: string }): Attachment => ({ name: plainName(name), text });

export function outputText(pane: string, text: string, cut: boolean): Attachment {
  const count = lineCount(text);
  const size = count === 1 ? 'line' : `${count.toLocaleString('en')} lines`;
  const amount = cut ? `last ${size}` : size.replace(/^line$/, '1 line');
  return { name: `${plainName(pane)} output, ${amount}`, text };
}

export const pastedTexts = (blocks: string[]): string[] => blocks.slice(0, -1).flatMap((block) => pastedBlock.exec(block)?.[1] ?? []);

export const ranged = (file: Attachment): Attachment => (file.from ? { ...file, name: `${file.name}:${lines(file)}` } : file);

function reachable(path: string, folder: string): string {
  const inside = path.toLowerCase().startsWith(`${folder.toLowerCase()}\\`);
  return folder.includes('#') && inside ? path.slice(folder.length + 1) : path;
}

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

export const typedText = (blocks: string[]): string =>
  blocks.filter((text, i) => i === blocks.length - 1 || !/^<(?:ide_(?:opened_file|selection)>|pasted_text )/.test(text)).join('\n');

export function shares(active: Attachment | null, { text, files }: Message): boolean {
  return !!active && !text.startsWith('/') && !files.some((file) => file.path === active.path && (!active.from || same(file, active)));
}

const mentions = (text: string): string[] =>
  [...text.matchAll(/(?:^|\s)@(?:"([^"]+)"|([^\s"]+))/g)].map(([, quoted, plain]) => (quoted ?? plain)!.replace(/#L\d+(?:-\d+)?$/, ''));

export function toCli({ text, files }: Message, folder = ''): { text: string; images: Embedded[]; paths?: string[]; pasted?: string[] } {
  const named = [...files.flatMap((file) => (file.path && !file.data ? [file.path] : [])), ...mentions(text)];
  const paths = named.length ? { paths: named } : {};
  if (!files.length) return { text, images: [], ...paths };
  const embedded = files.filter((file) => file.data).slice(0, maxEmbedded);
  const pictures = embedded.filter(isPicture);
  const documents = embedded.filter(isDocument);
  const texts = files.filter((file) => file.text !== undefined);
  const listed = files.flatMap((file) => {
    if (file.text !== undefined) return [`${token(file.name)}: pasted text ${texts.indexOf(file) + 1}`];
    const group = isPicture(file) ? pictures : documents;
    const at = (group as Attachment[]).indexOf(file) + 1;
    if (at) return [`${token(file.name)}: ${isPicture(file) ? 'image' : 'document'} ${at}${file.path ? ` ("${file.path}")` : ''}`];
    return file.path ? [`${token(file.name)}: @"${reachable(file.path, folder)}${file.from ? `#L${lines(file)}` : ''}"`] : [];
  });
  return {
    text: `${text}\n\n<attached_files>\n${listed.join('\n')}\n</attached_files>`,
    images: [...pictures, ...documents].map(({ mediaType, data }) => ({ mediaType, data })),
    ...paths,
    ...(texts.length ? { pasted: texts.map((file) => `<pasted_text name="${file.name}">\n${file.text}\n</pasted_text>`) } : {}),
  };
}

function rangeOf(name: string): { from?: number; to?: number } {
  const [, from, to = from] = /:(\d+)(?:-(\d+))?$/.exec(name) ?? [];
  return from ? { from: Number(from), to: Number(to) } : {};
}

function readEntry(line: string, embedded: Embedded[], pasted: string[]): { file: Attachment; part?: Embedded } | null {
  const [, name, kind, at, near, path, number] = entry.exec(line) ?? [];
  if (!name) return null;
  if (number) return { file: { name, text: pasted[Number(number) - 1] } };
  const part = kind ? embedded.filter(kind === 'image' ? isPicture : isDocument)[Number(at) - 1] : undefined;
  const range = rangeOf(name);
  const end = `#L${lines({ name, ...range })}`;
  if (range.from && path?.endsWith(end)) return { file: { name, path: path.slice(0, -end.length), ...range }, part };
  return { file: { ...part, name, path: near ?? path }, part };
}

export function fromCli(raw: string, embedded: Embedded[], pasted: string[] = []): Message {
  const listed = list.exec(raw)?.[1]?.split('\n') ?? [];
  const read = listed.map((line) => readEntry(line, embedded, pasted)).filter((found) => found !== null);
  const files = read.map(({ file }) => file);
  const taken = new Set(read.map(({ part }) => part));
  const left = embedded.filter((part) => !taken.has(part));
  for (const part of left) files.push({ ...part, name: free(isPicture(part) ? 'image.png' : 'document.pdf', files) });
  return { text: raw.replace(list, ''), files };
}
