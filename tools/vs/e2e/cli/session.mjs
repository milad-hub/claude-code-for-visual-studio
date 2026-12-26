import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createCopies } from './copies.mjs';
import { version } from './replies.mjs';

export const config = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');

export function openSession(options) {
  const { resume, resumeAt, saves } = options;
  const cwd = process.cwd();
  const folder = join(config, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  const id = resume ?? randomUUID();
  const file = join(folder, `${id}.jsonl`);
  if (resume && !existsSync(file)) throw new Error(`No conversation found with session ID: ${resume}`);
  const lines = resume ? readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : [];
  if (resumeAt && !lines.some((line) => line.uuid === resumeAt)) throw new Error(`No message found with ID: ${resumeAt}`);
  if (saves) mkdirSync(folder, { recursive: true });
  let last = resumeAt ?? lines.findLast((line) => line.uuid)?.uuid ?? null;

  const write = (line) => {
    lines.push(line);
    if (saves) appendFileSync(file, `${JSON.stringify(line)}\n`);
  };
  const add = (type, message, uuid, more = {}) => {
    const about = { timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'sdk-cli', cwd, sessionId: id, version };
    write({ parentUuid: last, isSidechain: false, type, message, uuid, ...about, ...more });
    last = uuid;
  };
  const end = (text) => write({ type: 'last-prompt', lastPrompt: text, leafUuid: last, sessionId: id });
  const texts = () => {
    const known = new Map(lines.filter((line) => line.uuid).map((line) => [line.uuid, line]));
    const chain = [];
    for (let line = known.get(last); line; line = known.get(line.parentUuid)) chain.unshift(line);
    return chain.flatMap(({ message }) => message.content).filter((part) => part.type === 'text').map((part) => part.text);
  };
  return { add, copies: createCopies({ cwd, folder: join(config, 'file-history', id), lines, write }), cwd, end, id, texts };
}
