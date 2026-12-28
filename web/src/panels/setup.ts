import { post, type Setup } from '../host.ts';
import { dialogName, note } from '../ui/dialog.ts';
import { type Child, h } from '../ui/dom.ts';
import { button, https, redrawPanels, show } from './shared.ts';

interface Finding { name: string; good: boolean; text: string; action?: [string, () => void] }

const soon = 3;
let found: Setup | null = null;

const signIn = (): void => post({ kind: 'openTerminal', account: 'login' });
const daysText = (days: number): string => {
  if (days < 1) return 'in less than a day';
  return days === 1 ? 'in 1 day' : `in ${days} days`;
};

export function signInWarning({ signedIn, days }: Setup): string {
  if (signedIn === false) return 'You are not signed in to Claude.';
  return signedIn && days !== undefined && days < soon ? `Your sign-in to Claude ends ${daysText(days)}.` : '';
}

function claudeFinding({ claude, version, problem }: Setup): Finding {
  const install: [string, () => void] = ['How to install', () => https('https://code.claude.com/docs/en/setup')];
  if (!claude) return { name: 'Claude', good: false, text: 'The claude command was not found in the PATH.', action: install };
  if (!version) return { name: 'Claude', good: false, text: `${claude} does not start. ${problem ?? ''}`, action: install };
  return { name: 'Claude', good: true, text: `${version}, ${claude}` };
}

function signInFinding(setup: Setup): Finding[] {
  const silent = 'This version of Claude does not tell. Update it to see it here.';
  if (setup.signedIn === undefined) return setup.version ? [{ name: 'Sign-in', good: false, text: silent }] : [];
  const problem = signInWarning(setup);
  const ends = setup.days === undefined ? '' : ` It ends ${daysText(setup.days)}.`;
  if (!problem) return [{ name: 'Sign-in', good: true, text: `You are signed in.${ends}` }];
  return [{ name: 'Sign-in', good: false, text: problem, action: ['Sign in', signIn] }];
}

export function findings(setup: Setup): Finding[] {
  const { others, git, key } = setup;
  const copies = others.length === 1 ? 'Another copy is' : `${others.length} other copies are`;
  const unused = `${copies} installed and not used: ${others.join(', ')}. The first one in the PATH is used.`;
  const paid = `${key} is set, so Claude uses that key and not your plan. To use your plan, remove it and start Visual Studio again.`;
  return [
    claudeFinding(setup),
    ...(others.length ? [{ name: 'Other copies', good: false, text: unused }] : []),
    ...signInFinding(setup),
    ...(key ? [{ name: 'API key', good: false, text: paid }] : []),
    {
      name: 'Git',
      good: git,
      text: git ? 'Found.' : 'git was not found in the PATH. Without it, Claude cannot see what changed in your repository.',
      ...(!git && { action: ['Get Git', () => https('https://git-scm.com/downloads/win')] as [string, () => void] }),
    },
  ];
}

const row = ({ name, good, text, action }: Finding): Child[] => [
  h('dt', {}, name),
  h('dd', { class: good ? 'good' : 'warn' }, text, action && h('div', {}, button(action[0], action[1]))),
];

function drawSetup(): Child[] {
  if (!found) return [note('Looking…', 'quiet')];
  return [h('dl', { class: 'dialog-facts' }, ...findings(found).flatMap(row)), h('div', { class: 'dialog-buttons' }, button('Check again', check))];
}

function check(): void {
  found = null;
  post({ kind: 'checkSetup' });
  redrawPanels();
}

export function openSetup(): void {
  show({ name: 'setup', title: 'Check the setup', draw: drawSetup });
  check();
}

export function onSetup(setup: Setup): string {
  found = setup;
  if (dialogName() !== 'setup') return signInWarning(setup);
  redrawPanels();
  return '';
}
