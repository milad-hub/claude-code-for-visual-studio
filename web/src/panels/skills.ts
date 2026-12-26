import { type CliEvent } from '../host.ts';
import { matches, note, row } from '../ui/dialog.ts';
import { type Child, h } from '../ui/dom.ts';
import { loaded, save, select, waiting } from './shared.ts';

const skillStates: [string, string][] = [['on', 'On'], ['name-only', 'Name only'], ['user-invocable-only', 'User only'], ['off', 'Off']];

function stateOf(skill: CliEvent): Child {
  const state = skillStates.find(([id]) => id === skill.state)?.[1];
  if (!state) return null;
  if (skill.source === 'plugin') return skill.state !== 'on' && h('span', { class: 'dialog-state' }, state);
  return select(`state:${skill.name}`, `${skill.name} state`, String(skill.state), skillStates, (value) => {
    skill.state = value;
    save({ kind: 'setSkill', name: String(skill.name), value });
  });
}

export function drawSkills(query: string): Child[] {
  const data = loaded('get_skills_dialog');
  if (!data?.skills) return waiting('get_skills_dialog');
  const skills = (data.skills as CliEvent[]).filter((s) => matches(query, s.name, s.display_name, s.description));
  return [
    ...skills.map((skill) => {
      const meta = [skill.source, skill.tokens ? `~${skill.tokens} tokens` : ''].filter(Boolean).join(' · ');
      const about = h('span', { class: 'clamp' }, String(skill.description ?? ''));
      const detail = h('span', { class: 'stack' }, about, h('span', { class: 'dialog-meta' }, meta));
      return row(`skill:${skill.name}`, `/${skill.display_name ?? skill.name}`, detail, stateOf(skill));
    }),
    skills.length ? null : note('No commands match.', 'quiet'),
  ];
}
