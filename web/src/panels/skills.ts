import { type CliEvent } from '../host.ts';
import { matches, note, row } from '../ui/dialog.ts';
import { type Child, h } from '../ui/dom.ts';
import { loaded, save, select, waiting } from './shared.ts';

const skillStates: [string, string][] = [['on', 'On'], ['name-only', 'Name only'], ['user-invocable-only', 'User only'], ['off', 'Off']];

export function drawSkills(query: string): Child[] {
  const data = loaded('get_skills_dialog');
  if (!data?.skills) return waiting('get_skills_dialog');
  const skills = (data.skills as CliEvent[]).filter((s) => matches(query, s.name, s.display_name, s.description));
  return [
    ...skills.map((skill) => {
      const meta = [skill.source, skill.tokens ? `~${skill.tokens} tokens` : ''].filter(Boolean).join(' · ');
      const state = skillStates.find(([id]) => id === skill.state)?.[1];
      const pick = select(`state:${skill.name}`, `${skill.name} state`, String(skill.state), skillStates, (value) => {
        skill.state = value;
        save({ kind: 'setSkill', name: String(skill.name), value });
      });
      return row(`skill:${skill.name}`, `/${skill.display_name ?? skill.name}`, h('span', { class: 'stack' }, h('span', { class: 'clamp' }, String(skill.description ?? '')), h('span', { class: 'dialog-meta' }, meta)), skill.source === 'plugin' || !state ? (state && skill.state !== 'on' ? h('span', { class: 'dialog-state' }, state) : null) : pick);
    }),
    skills.length ? null : note('No commands match.', 'quiet'),
  ];
}
