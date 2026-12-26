import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { version } from './replies.mjs';

export const config = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');

export function openSession({ resume, saves }) {
  const cwd = process.cwd();
  const folder = join(config, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  const id = resume ?? randomUUID();
  const file = join(folder, `${id}.jsonl`);
  if (resume && !existsSync(file)) throw new Error(`No conversation found with session ID: ${resume}`);
  const lines = resume ? readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : [];
  if (saves) mkdirSync(folder, { recursive: true });

  const add = (type, message, uuid, more = {}) => {
    const line = { parentUuid: lines.at(-1)?.uuid ?? null, isSidechain: false, type, message, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'sdk-cli', cwd, sessionId: id, version, ...more };
    lines.push(line);
    if (saves) appendFileSync(file, `${JSON.stringify(line)}\n`);
  };
  const texts = () => lines.flatMap(({ message }) => message.content).filter((part) => part.type === 'text').map((part) => part.text);
  return { add, cwd, id, texts };
}
