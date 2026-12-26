import { type CliEvent, post } from '../host.ts';
import { closeDialog, note, row, section, toggle } from '../ui/dialog.ts';
import { type Child, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { ask, loaded, redrawPanels, save, show, waiting } from './shared.ts';

function drawInstructions(): Child[] {
  const data = loaded('get_memory_dialog');
  if (!data?.files) return waiting('get_memory_dialog');
  return (data.files as CliEvent[])
    .filter((file) => file.kind === 'user' || file.kind === 'project')
    .map((file) => {
      const where = file.kind === 'user' ? '~/.claude/CLAUDE.md' : './CLAUDE.md';
      return row(
        `file:${file.kind}`,
        file.label ?? (file.kind === 'user' ? 'User instructions' : 'Project instructions'),
        file.exists ? `Saved in ${where}` : `Create ${where}`,
        null,
        () => {
          post({ kind: 'openClaudeFile', which: file.kind });
          closeDialog(false);
        },
      );
    });
}

function drawMemory(): Child[] {
  const data = loaded('get_memory_dialog');
  if (!data?.files) return waiting('get_memory_dialog');
  const memories = (data.memories ?? []) as CliEvent[];
  const auto = data.auto_memory ?? {};
  return [
    row(
      'auto',
      'Auto-memory',
      auto.toggleable ? 'Lets Claude keep notes between sessions. Sets the default for all projects.' : String(auto.status ?? ''),
      auto.toggleable
        ? toggle('auto-switch', !!auto.enabled, 'Auto-memory', () => {
            auto.enabled = !auto.enabled;
            save({ kind: 'setAutoMemory', on: auto.enabled });
            redrawPanels();
          })
        : h('span', { class: 'dialog-state' }, auto.enabled ? 'On' : 'Off'),
    ),
    row('instructions', 'Instructions', 'Edit CLAUDE.md files', icon('right', 14), showInstructions),
    memories.length
      ? section(
          'Memories',
          ...memories.map((m, i) => {
            const path = typeof m.path === 'string' ? m.path : '';
            return row(
              `memory:${i}`,
              String(m.label ?? m.name ?? path.split(/[\\/]/).pop() ?? ''),
              m.description,
              null,
              path ? () => post({ kind: 'openFile', path }) : undefined,
            );
          }),
        )
      : note('No memories saved for this project yet.', 'quiet'),
    ...((data.folders ?? []) as CliEvent[]).map((folder, i) =>
      row(`folder:${i}`, String(folder.label ?? 'Open folder'), folder.description || null, icon('right', 14), () =>
        post({ kind: 'openFolder', path: String(folder.path) }),
      ),
    ),
  ];
}

export function showInstructions(): void {
  ask('get_memory_dialog');
  show({ name: 'instructions', title: 'Instructions', draw: drawInstructions });
}

export function showMemory(): void {
  ask('get_memory_dialog');
  show({ name: 'memory', title: 'Memory', draw: drawMemory });
}
