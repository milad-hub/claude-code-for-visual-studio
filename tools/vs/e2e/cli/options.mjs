const fixed = { '--input-format': 'stream-json', '--output-format': 'stream-json', '--permission-prompt-tool': 'stdio' };
const switches = ['-p', '--verbose', '--include-partial-messages', '--replay-user-messages'];
const extra = ['--fork-session', '--no-session-persistence', '--prompt-suggestions', '--strict-mcp-config'];
const values = { '--effort': 'effort', '--mcp-config': 'servers', '--model': 'model', '--permission-mode': 'mode', '--resume': 'resume', '--resume-session-at': 'resumeAt', '--setting-sources': 'sources', '--worktree': 'worktree' };

export function readOptions(list) {
  const options = { mode: 'default', model: 'default', fork: list.includes('--fork-session'), saves: !list.includes('--no-session-persistence') };
  const missing = new Set([...switches, ...Object.keys(fixed)]);
  for (let i = 0; i < list.length; i++) {
    const name = list[i];
    missing.delete(name);
    if (switches.includes(name) || extra.includes(name)) continue;
    const value = list[++i];
    if (value === undefined || !(name in fixed || name in values)) throw new Error(`the option ${name} is not known here`);
    if (name in fixed && fixed[name] !== value) throw new Error(`${name} must be ${fixed[name]}, not ${value}`);
    if (name in values) options[values[name]] = value;
  }
  if (missing.size) throw new Error(`these options are missing: ${[...missing].join(', ')}`);
  if (options.mode === 'manual') options.mode = 'default';
  return options;
}
