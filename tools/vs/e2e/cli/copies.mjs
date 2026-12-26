import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { patch } from './tools.mjs';

export function createCopies({ cwd, folder, lines, write }) {
  const full = (path) => (isAbsolute(path) ? path : join(cwd, path));
  const now = (path) => (existsSync(full(path)) ? readFileSync(full(path)) : null);
  const read = (copy) => (copy.backupFileName ? readFileSync(join(folder, copy.backupFileName)) : null);
  const same = (a, b) => (a === null || b === null ? a === b : a.equals(b));

  const known = () => {
    const found = new Map();
    for (const line of lines) {
      if (line.type === 'file-history-delta') found.set(line.trackingPath, line.backup);
      if (line.type === 'file-history-snapshot') for (const [path, copy] of Object.entries(line.snapshot.trackedFileBackups)) found.set(path, copy);
    }
    return found;
  };
  const keep = (path, before) => {
    const content = now(path);
    if (before && same(read(before), content)) return before;
    const number = (before?.version ?? 0) + 1;
    const name = content && `${createHash('sha256').update(path).digest('hex').slice(0, 16)}@v${number}`;
    if (name) {
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, name), content);
    }
    return { backupFileName: name, version: number, backupTime: new Date().toISOString(), realParentDir: cwd };
  };

  const begin = (messageId) => {
    const trackedFileBackups = Object.fromEntries([...known()].map(([path, copy]) => [path, keep(path, copy)]));
    write({ type: 'file-history-snapshot', messageId, snapshot: { messageId, trackedFileBackups, timestamp: new Date().toISOString() }, isSnapshotUpdate: false });
  };
  const track = (file, messageId) => {
    const path = relative(cwd, file).startsWith('..') ? file : relative(cwd, file);
    if (known().has(path)) return;
    const { messageId: snapshotMessageId } = lines.findLast((line) => line.type === 'file-history-snapshot');
    write({ type: 'file-history-delta', messageId, snapshotMessageId, trackingPath: path, backup: keep(path), timestamp: new Date().toISOString() });
  };
  const at = (messageId) => {
    const start = lines.findIndex((line) => line.type === 'file-history-snapshot' && line.messageId === messageId);
    if (start < 0) return null;
    const later = lines.slice(start).filter((line) => line.type === 'file-history-delta').toReversed();
    return new Map([...later.map((line) => [line.trackingPath, line.backup]), ...Object.entries(lines[start].snapshot.trackedFileBackups)]);
  };
  const rewind = ({ dry_run, user_message_id }) => {
    const wanted = at(user_message_id);
    if (!wanted) return { canRewind: false, error: 'No file checkpoint found for this message.' };
    const changed = [...wanted].map(([path, copy]) => ({ path, before: now(path), after: read(copy) })).filter(({ after, before }) => !same(after, before));
    if (!dry_run) {
      for (const { after, path } of changed) {
        if (after) writeFileSync(full(path), after);
        else rmSync(full(path));
      }
      return { canRewind: true, skippedLinks: 0 };
    }
    const counts = changed.map(({ after, before }) => patch(String(before ?? ''), String(after ?? ''))[0]);
    const sum = (name) => counts.reduce((all, part) => all + part[name], 0);
    return { canRewind: true, filesChanged: changed.map(({ path }) => full(path)), insertions: sum('newLines'), deletions: sum('oldLines') };
  };
  return { begin, rewind, track };
}
