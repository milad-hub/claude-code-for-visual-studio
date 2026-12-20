import { h, type Child } from './dom.ts';
import { post, type CliEvent } from './host.ts';
import { icon } from './icons.ts';
import { renderMarkdown } from './markdown.ts';
import { block, diff, hunksOf, summarize } from './tools.ts';

export interface Choice { label: string; run: () => void }

const settle = 400;
const places: Record<string, string> = {
  session: 'this session',
  localSettings: 'in this project',
  projectSettings: 'in this project, for the whole team',
  userSettings: 'in every project',
};

export function alwaysLabel(suggestions: CliEvent[] | undefined): string | null {
  if (!suggestions?.length) return null;
  const labels = suggestions.map((s) => {
    const place = places[s.destination];
    if (!place) return null;
    if (s.type === 'setMode') return s.mode === 'acceptEdits' ? `allow all edits ${place}` : `switch to ${s.mode} mode ${place}`;
    if (s.type === 'addRules' && s.behavior === 'allow') return `don't ask again for ${s.rules.map((r: CliEvent) => (r.ruleContent ? `${r.toolName}(${r.ruleContent})` : r.toolName)).join(', ')} ${place}`;
    if (s.type === 'addDirectories') return `allow access to ${s.directories.join(', ')} ${place}`;
    return null;
  });
  return labels.includes(null) ? null : `Yes, ${labels.join(', and ')}`;
}

export const isFlagged = (request: CliEvent): boolean => request.subtype === 'request_user_dialog';

export function flaggedCard(from: string, to: string, choose: (choice?: 'retry_fallback' | 'edit_prompt') => void): HTMLElement {
  return choiceCard(
    'Session paused',
    [h('div', {}, `The safeguards of ${from} flagged this message. This can also happen with normal, safe messages.`)],
    [
      { label: `Switch to ${to} and continue`, run: () => choose('retry_fallback') },
      { label: `Edit the message and try again with ${from}`, run: () => choose('edit_prompt') },
      { label: 'Stop here', run: () => choose() },
    ],
  );
}

export function requestCard(id: string, request: CliEvent, done: () => void): HTMLElement {
  const answer = (allow: boolean, extra: { always?: boolean; mode?: string; message?: string; answers?: Record<string, string> } = {}): void => {
    post({ kind: 'answer', id, allow, ...extra });
    done();
  };
  if (request.tool_name === 'AskUserQuestion' && request.input?.questions?.length && Array.isArray(request.input.questions)) return questionCard(request.input.questions, answer);
  if (request.tool_name === 'ExitPlanMode') return planCard(request.input ?? {}, answer);
  return permissionCard(request, answer);
}

type Answer = (allow: boolean, extra?: { always?: boolean; mode?: string; message?: string; answers?: Record<string, string> }) => void;

function permissionCard(request: CliEvent, answer: Answer): HTMLElement {
  const input = request.input ?? {};
  const summary = summarize(request.tool_name, input);
  const hunks = hunksOf(request.tool_name, input);
  const shell = request.tool_name === 'Bash' || request.tool_name === 'PowerShell';
  const what = summary.text && h('code', {}, summary.text);
  const title: Child[] = shell ? [`Allow this ${summary.name} command?`] : hunks.length ? [`Allow ${summary.name === 'Write' ? 'write' : 'edit'} to `, what, '?'] : [`Allow ${summary.name} `, what, '?'];
  const folder = summary.path?.replace(/[\\/]?[^\\/]*$/, '');
  const always = alwaysLabel(request.permission_suggestions);
  return choiceCard(
    title,
    [
      shell && input.description && h('div', { class: 'muted' }, input.description),
      hunks.length > 0 && folder && h('div', { class: 'muted folder' }, folder),
      hunks.length ? diff(hunks, summary.path) : h('div', { class: 'detail-box' }, block(shell ? 'RUN' : 'IN', shell ? String(input.command) : JSON.stringify(input, null, 2))),
      request.decision_reason && h('div', { class: 'muted' }, String(request.decision_reason)),
    ],
    [{ label: 'Yes', run: () => answer(true) }, ...(always ? [{ label: always, run: () => answer(true, { always: true }) }] : []), { label: 'No', run: () => answer(false) }],
    (message) => answer(false, { message }),
  );
}

function planCard(input: CliEvent, answer: Answer): HTMLElement {
  return choiceCard(
    'Accept this plan?',
    [h('div', { class: 'md plan-text' }, renderMarkdown(String(input.plan ?? '')))],
    [
      { label: 'Yes, and accept edits automatically', run: () => answer(true, { mode: 'acceptEdits' }) },
      { label: 'Yes, and ask before each edit', run: () => answer(true, { mode: 'default' }) },
      { label: 'No, keep planning', run: () => answer(false) },
    ],
    (message) => answer(false, { message }),
  );
}

export function choiceCard(title: string | Child[], details: Child[], choices: Choice[], reply?: (message: string) => void): HTMLElement {
  const input = h('input', { class: 'card-reply', label: 'Tell Claude what to do instead' });
  input.placeholder = 'Tell Claude what to do instead';
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing && input.value.trim()) reply?.(input.value.trim());
  });
  const heading = h('div', { class: 'card-title' }, ...(typeof title === 'string' ? [title] : title));
  const fold = h('button', { class: 'ghost fold', label: 'Fold', title: 'Fold', click: () => fold.setAttribute('aria-expanded', String(!card.classList.toggle('folded'))) }, icon('down'));
  fold.ariaExpanded = 'true';
  const last = choices.length - 1;
  const card = h(
    'div',
    { class: 'card', role: 'alertdialog' },
    heading,
    fold,
    h('div', { class: 'card-body' }, ...details),
    h('div', { class: 'card-choices' }, ...choices.map((choice, i) => h('button', { class: i ? 'choice' : 'choice first', click: choice.run }, h('kbd', {}, String(i + 1)), h('span', {}, choice.label), i === last && h('span', { class: 'esc' }, 'Esc'))), reply && h('label', { class: 'reply' }, h('kbd', {}, String(choices.length + 1)), input)),
  );
  card.ariaLabel = heading.textContent;
  card.tabIndex = -1;
  const shown = performance.now();
  card.addEventListener('keydown', (event) => {
    const typing = event.target === input;
    if (!typing && (event.repeat || performance.now() - shown < settle)) return event.preventDefault();
    if (card.classList.contains('folded')) return;
    if (event.key === 'Escape') choices.at(-1)!.run();
    if (event.isComposing || (typing && event.key === 'ArrowDown')) return;
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step) {
      const stops = [...card.querySelectorAll<HTMLElement>('.choice, .card-reply')];
      const at = Math.max(0, stops.indexOf(document.activeElement as HTMLElement));
      event.preventDefault();
      stops[(at + step + stops.length) % stops.length]!.focus();
      return;
    }
    const choice = event.target === input || event.ctrlKey || event.altKey ? undefined : choices[Number(event.key) - 1];
    if (reply && !typing && !event.ctrlKey && !event.altKey && Number(event.key) === choices.length + 1) {
      event.preventDefault();
      input.focus();
    }
    if (choice) {
      event.preventDefault();
      choice.run();
    }
  });
  return card;
}

function questionCard(questions: CliEvent[], answer: Answer): HTMLElement {
  const answers: Record<string, string> = {};
  const missing = (): number => questions.findIndex((q) => !answers[q.question]);
  let current = 0;
  const submit = h('button', { class: 'primary', click: () => (missing() < 0 ? answer(true, { answers }) : show((current + 1) % questions.length)) });
  const tabs = questions.map((_, index) => h('button', { class: 'tab', role: 'tab', click: () => show(index) }));
  const refresh = (): void => {
    submit.textContent = missing() < 0 || questions.length === 1 ? 'Submit' : 'Next';
    submit.disabled = !answers[questions[current]!.question] && missing() >= 0;
    tabs.forEach((tab, index) => {
      const question = questions[index]!;
      tab.classList.toggle('current', index === current);
      tab.setAttribute('aria-selected', String(index === current));
      tab.replaceChildren(question.header || `Question ${index + 1}`, ...(answers[question.question] ? [icon('check', 12)] : []));
    });
  };
  const show = (index: number): void => {
    current = index;
    sections.forEach((section, i) => (section.hidden = i !== index));
    refresh();
    const section = sections[index]!;
    const other = section.querySelector<HTMLInputElement>('.card-reply');
    (section.querySelector<HTMLInputElement>('input:checked') ?? (other?.value ? other : section.querySelector('input')))?.focus();
  };
  const sections = questions.map((question, index) => {
    const group = h('div', { class: 'question', role: 'group', label: question.question }, h('div', { class: 'card-title' }, question.question));
    const other = h('input', { class: 'card-reply', label: 'Other answer' });
    other.placeholder = 'Other';
    const boxes = (question.options as CliEvent[]).map((option) => {
      const box = h('input');
      box.type = question.multiSelect ? 'checkbox' : 'radio';
      box.name = `question-${index}`;
      box.value = option.label;
      group.append(h('label', { class: 'option' }, box, h('span', {}, h('span', { class: 'option-label' }, option.label), option.description && h('span', { class: 'muted' }, option.description))));
      return box;
    });
    const update = (): void => {
      const chosen = boxes.filter((b) => b.checked).map((b) => b.value);
      const typed = other.value.trim();
      answers[question.question] = [...(typed && !question.multiSelect ? [] : chosen), ...(typed ? [typed] : [])].join(', ');
      refresh();
    };
    boxes.forEach((box) => box.addEventListener('change', () => (question.multiSelect || (other.value = ''), update())));
    other.addEventListener('input', update);
    group.append(other);
    return group;
  });
  sections.forEach((section, i) => (section.hidden = i > 0));
  refresh();
  const card = h('div', { class: 'card', role: 'alertdialog', label: 'Question' }, questions.length > 1 && h('div', { class: 'tabs', role: 'tablist' }, ...tabs), h('div', { class: 'card-body' }, ...sections), h('div', { class: 'card-buttons' }, h('button', { class: 'secondary', click: () => answer(false, { message: 'The user skipped the question.' }) }, 'Skip'), submit));
  card.tabIndex = -1;
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') answer(false, { message: 'The user skipped the question.' });
    if (event.key === 'Enter' && !event.isComposing && !submit.disabled && event.target instanceof HTMLInputElement) submit.click();
  });
  return card;
}
