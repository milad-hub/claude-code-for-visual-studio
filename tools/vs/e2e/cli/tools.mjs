import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const mark = '\ufeff';

function read(file) {
  const raw = readFileSync(file, 'utf8');
  const windows = raw.includes('\r\n');
  const marked = raw.startsWith(mark);
  const text = raw.slice(marked ? 1 : 0).replaceAll('\r\n', '\n');
  const save = (changed) => writeFileSync(file, (marked ? mark : '') + (windows ? changed.replaceAll('\n', '\r\n') : changed));
  return { save, text };
}

const linesOf = (text) => (text ? text.split('\n') : []);

export function patch(before, after) {
  const [old, now] = [linesOf(before), linesOf(after)];
  let start = 0;
  while (start < old.length && start < now.length && old[start] === now[start]) start++;
  let end = 0;
  while (end < old.length - start && end < now.length - start && old.at(-1 - end) === now.at(-1 - end)) end++;
  const [gone, added] = [old.slice(start, old.length - end), now.slice(start, now.length - end)];
  return [{ oldStart: start + 1, oldLines: gone.length, newStart: start + 1, newLines: added.length, lines: [...gone.map((line) => `-${line}`), ...added.map((line) => `+${line}`)] }];
}

export const fileTools = {
  Read({ file_path }) {
    const lines = read(file_path).text.split('\n');
    return {
      text: lines.map((line, i) => `${i + 1}\t${line}`).join('\n'),
      result: { type: 'text', file: { filePath: file_path, content: lines.join('\n'), numLines: lines.length, startLine: 1, totalLines: lines.length } },
    };
  },
  Edit({ file_path, new_string, old_string }) {
    const file = read(file_path);
    if (file.text.split(old_string).length !== 2) throw new Error('old_string must be in the file exactly once');
    const changed = file.text.replace(old_string, () => new_string);
    file.save(changed);
    return {
      text: `The file ${file_path} has been updated successfully.`,
      result: { filePath: file_path, oldString: old_string, newString: new_string, originalFile: file.text, structuredPatch: patch(file.text, changed), replaceAll: false },
    };
  },
  Write({ content, file_path }) {
    const before = existsSync(file_path) ? read(file_path).text : null;
    writeFileSync(file_path, content);
    return {
      text: before === null ? `File created successfully at: ${file_path}` : `The file ${file_path} has been updated successfully.`,
      result: { type: before === null ? 'create' : 'update', filePath: file_path, content, structuredPatch: before === null ? [] : patch(before, content), originalFile: before },
    };
  },
  Bash({ command }, { reportsChanges }) {
    const [, from, to, file] = /^sed -i 's\/(\w+)\/(\w+)\/' "([^"]+)"$/.exec(command) ?? [];
    if (!file) throw new Error('the stand-in never runs a command');
    const { save, text } = read(file);
    const changed = text.replace(from, to);
    save(changed);
    const bashEditDiff = { files: [{ filePath: file, hunks: patch(text, changed) }], moreFiles: 0, changedFiles: [file], screened: true };
    return { text: '', result: { stdout: '', stderr: '', interrupted: false, isImage: false, ...(reportsChanges ? { bashEditDiff } : {}) } };
  },
};

export const asksTheUser = {
  AskUserQuestion({ answers = {}, questions }) {
    const said = Object.entries(answers).map(([question, answer]) => `"${question}"="${answer}"`).join(', ');
    return { text: `Your questions have been answered: ${said}. You can now continue with these answers in mind.`, result: { questions, answers } };
  },
  ExitPlanMode: ({ plan, planFilePath }, before) => ({
    text: plan === before.plan ? 'User has approved your plan. You can now start coding.' : `User has approved your plan.\n\n## Approved Plan (edited by user):\n${plan}`,
    result: { plan, isAgent: false, filePath: planFilePath },
  }),
};
