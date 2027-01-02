import { post } from '../host.ts';
import { showDialog } from '../ui/dialog.ts';
import { byId, h } from '../ui/dom.ts';
import { renderMarkdown } from '../ui/markdown.ts';
import { prefer, preferences, state } from './state.ts';
import { fillBar } from './updates.ts';

declare const extensionNews: { version: string; text: string };
const { version, text } = extensionNews;
const project = 'https://github.com/milad-hub/claude-code-for-visual-studio';

export function showNews(): void {
  byId('fresh').hidden = true;
  showDialog({ name: 'news', title: `What's new in ${version}`, draw: () => [h('div', { class: 'md news' }, renderMarkdown(text))] });
}

export function startNews(): void {
  if (preferences.seenVersion === version) return;
  const firstStart = !localStorage.length;
  prefer({ seenVersion: version });
  if (firstStart) return;
  const bar = byId('fresh');
  fillBar(bar, `This extension was updated to ${version}.`, "What's new", showNews, () => (bar.hidden = true));
}

export function reportProblem(): void {
  const known = { template: 'bug_report.yml', version, 'visual-studio': state.host, claude: state.version };
  post({ kind: 'openLink', url: `${project}/issues/new?${new URLSearchParams(known)}` });
}
