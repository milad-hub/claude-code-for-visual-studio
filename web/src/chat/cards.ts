import { h, type Child } from '../ui/dom.ts';
import { post, type CliEvent } from '../host.ts';
import { icon } from '../ui/icons.ts';
import { renderMarkdown } from '../ui/markdown.ts';
import { changeCount, diff, hunksOf, type Hunk } from './diff.ts';
import { build, isPart, split } from './parts.ts';
import { block, summarize } from './tools.ts';

export interface Choice { label: string; run: () => void }

const settle = 400;
const places: Record<string, string> = {
  session: 'this session',
  localSettings: 'in this project',
  projectSettings: 'in this project, for the whole team',
  userSettings: 'in every project',
};
const rulePlaces: Record<string, string> = { ...places, localSettings: 'for this project (just you)', projectSettings: 'for this project (the whole team)', userSettings: 'for every project' };

const ruleText = (rule: CliEvent): string => (!rule.ruleContent ? rule.toolName : rule.toolName === 'Bash' || rule.toolName === 'PowerShell' ? rule.ruleContent : `${rule.toolName}(${rule.ruleContent})`);

function alwaysLabel(suggestions: CliEvent[] | undefined): string | null {
  if (!suggestions?.length) return null;
  const labels = suggestions.map((s) => {
    const place = places[s.destination];
    if (!place) return null;
    if (s.type === 'setMode') return s.mode === 'acceptEdits' ? `allow all edits and deletes ${place}` : `switch to ${s.mode} mode ${place}`;
    if (s.type === 'addRules' && s.behavior === 'allow') return `allow ${s.rules.map(ruleText).join(', ')} ${rulePlaces[s.destination]}`;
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

export const isEdit = (request: CliEvent): boolean => ['Edit', 'MultiEdit', 'Write'].includes(request.tool_name);

const around = 2;

const editedText = { changed: 'You changed this edit in the editor. Yes uses your text.', same: '', closed: 'The editor window is closed, so your changes are gone. Yes uses Claude’s edit.' };

export function drawEdited(card: Element, state: keyof typeof editedText): void {
  const note = card.querySelector('.card-edited');
  if (note) note.textContent = editedText[state];
  for (const box of card.querySelectorAll<HTMLInputElement>('.part input')) box.disabled = state === 'changed';
  const parts = card.querySelector('.card-parts');
  parts?.classList.toggle('off', state === 'changed');
  parts?.dispatchEvent(new Event('edited'));
}

const hidden = /\r(?!\n)|(?![\r\n\t])[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu;
const visible = (text: string): string => text.replace(hidden, (sign) => `⟨U+${sign.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}⟩`);

const signed = (sign: string, lines: string[]): string[] => lines.map((line) => sign + line);

function partsOf(id: string, input: CliEvent, path: string | undefined, changed: (hunks: Hunk[], taken: number, all: number, typed: boolean) => void): HTMLElement | null {
  if (input.replace_all || typeof input.old_string !== 'string' || typeof input.new_string !== 'string') return null;
  const pieces = split(input.old_string, input.new_string);
  const all = pieces.filter(isPart).length;
  if (all < 2) return null;
  const boxes: HTMLInputElement[] = [];
  const hunks: Hunk[] = [];
  const list = h('div', { class: 'card-parts', role: 'group', label: 'Parts of this edit' });
  const refresh = (): boolean[] => {
    const taken = boxes.map((box) => box.checked);
    list.querySelectorAll('.part').forEach((part, i) => part.classList.toggle('left-out', !taken[i]));
    changed(hunks.filter((_, i) => taken[i]), taken.filter(Boolean).length, all, list.classList.contains('off'));
    return taken;
  };
  list.addEventListener('edited', refresh);
  for (const [i, piece] of pieces.entries()) {
    if (!isPart(piece)) continue;
    const [above, below] = [pieces[i - 1], pieces[i + 1]] as (string[] | undefined)[];
    const box = h('input');
    box.type = 'checkbox';
    box.checked = true;
    box.addEventListener('change', () => post({ kind: 'pick', id, text: build(pieces, refresh()) }));
    boxes.push(box);
    const hunk = { oldStart: 0, newStart: 0, lines: [...signed('-', piece.before), ...signed('+', piece.after)] };
    hunks.push(hunk);
    const shown = { ...hunk, lines: [...signed(' ', above?.slice(-around) ?? []), ...hunk.lines, ...signed(' ', below?.slice(0, around) ?? [])] };
    list.append(h('div', { class: 'part' }, h('label', {}, box, `Part ${boxes.length} of ${all}`), diff([shown], path)));
  }
  return list;
}

export function requestCard(id: string, request: CliEvent, solution: string, auto: boolean, done: (waits: boolean) => void): HTMLElement {
  const answer = (allow: boolean, extra: { always?: boolean; mode?: string; message?: string; answers?: Record<string, string> } = {}): void => {
    post({ kind: 'answer', id, allow, ...extra });
    done(allow && isEdit(request));
  };
  if (request.tool_name === 'AskUserQuestion' && request.input?.questions?.length && Array.isArray(request.input.questions)) return questionCard(request.input.questions, answer);
  if (request.tool_name === 'ExitPlanMode') return planCard(request.input ?? {}, auto, answer);
  return permissionCard(id, request, solution, answer);
}

type Answer = (allow: boolean, extra?: { always?: boolean; mode?: string; message?: string; answers?: Record<string, string> }) => void;

function permissionCard(id: string, request: CliEvent, solution: string, answer: Answer): HTMLElement {
  const input = request.input ?? {};
  const own = request.mcp_server?.source === 'sdk';
  const build = own && request.tool_name === 'mcp__visual-studio__build';
  if (own && request.tool_name === 'mcp__visual-studio__get_debug_values') return valuesCard(input, answer);
  const summary = summarize(request.tool_name, input, own);
  const hunks = hunksOf(request.tool_name, input);
  const shell = request.tool_name === 'Bash' || request.tool_name === 'PowerShell';
  const what = summary.text && (hunks.length ? h('button', { class: 'open-diff', title: 'Open the change in the editor', click: () => post({ kind: 'previewEdit', id }) }, h('code', {}, summary.text)) : h('code', {}, summary.text));
  const changed = h('span', { class: 'card-count' });
  const count = (counted: Hunk[]): void => {
    const { added, removed } = changeCount(counted);
    changed.replaceChildren(...[added > 0 && h('span', { class: 'added' }, `+${added}`), removed > 0 && h('span', { class: 'removed' }, `−${removed}`)].filter((el) => el !== false));
  };
  count(hunks);
  const parts = request.tool_name !== 'Edit' ? null : partsOf(id, input, summary.path, (taken, some, all, typed) => {
    count(taken);
    const [yes, ...rest] = [...card.querySelectorAll<HTMLButtonElement>('.choice')].slice(0, always ? 2 : 1);
    yes!.querySelector('span')!.textContent = typed || some === all ? 'Yes' : `Yes, ${some} of ${all} parts`;
    for (const button of [yes!, ...rest]) button.disabled = !typed && !some;
  });
  const title: Child[] = build ? [input.rebuild === true ? 'Rebuild ' : 'Build ', h('code', {}, String(input.project || solution || 'the solution')), ' in Visual Studio?'] : shell ? [`Allow this ${summary.name === 'Bash' ? 'bash' : summary.name} command?`] : hunks.length ? [summary.name === 'Write' ? 'Write ' : 'Make this edit to ', what, '? ', changed] : [`Allow ${summary.name} `, what, '?'];
  const folder = summary.path?.replace(/[\\/]?[^\\/]*$/, '');
  const allowed = alwaysLabel(request.permission_suggestions);
  const always = build && allowed ? allowed.replace(request.tool_name, 'building') : allowed;
  const card: HTMLElement = choiceCard(
    title,
    [
      shell && input.description && h('div', { class: 'muted' }, input.description),
      hunks.length > 0 && folder && h('div', { class: 'muted folder' }, folder),
      build ? h('div', { class: 'muted' }, 'A build can run scripts and tools of the project.') : parts ? parts : hunks.length ? diff(hunks, summary.path) : h('div', { class: 'detail-box' }, block(shell ? 'RUN' : 'IN', visible(shell ? String(input.command) : JSON.stringify(input, null, 2)))),
      shell && input.dangerouslyDisableSandbox === true && h('div', { class: 'card-warning' }, 'This command runs outside the sandbox.'),
      isEdit(request) && h('div', { class: 'card-edited', role: 'status' }),
      request.decision_reason && h('div', { class: 'muted' }, String(request.decision_reason)),
    ],
    [{ label: 'Yes', run: () => answer(true) }, ...(always ? [{ label: always, run: () => answer(true, { always: true }) }] : []), { label: 'No', run: () => answer(false) }],
    (message) => answer(false, { message }),
  );
  parts?.dispatchEvent(new Event('edited'));
  return card;
}

function valuesCard(input: CliEvent, answer: Answer): HTMLElement {
  return choiceCard(
    ['Let Claude read the variables of ', h('code', {}, String(input.function)), '?'],
    [
      input.place && h('div', { class: 'muted folder' }, String(input.place)),
      h('div', {}, 'Claude gets the arguments, the local variables and the exception message of this frame. No code of the program is run.'),
      h('div', { class: 'muted' }, 'Values whose name looks like a password, token, key or secret are hidden. Other values are sent as they are.'),
    ],
    [{ label: 'Yes, this time', run: () => answer(true) }, { label: 'No', run: () => answer(false) }],
    (message) => answer(false, { message }),
  );
}

function planCard(input: CliEvent, auto: boolean, answer: Answer): HTMLElement {
  return choiceCard(
    'Accept this plan?',
    [h('div', { class: 'md plan-text' }, renderMarkdown(String(input.plan ?? '')))],
    [
      auto ? { label: 'Yes, and use auto mode', run: () => answer(true, { mode: 'auto' }) } : { label: 'Yes, and accept edits automatically', run: () => answer(true, { mode: 'acceptEdits' }) },
      { label: 'Yes, and manually approve edits', run: () => answer(true, { mode: 'default' }) },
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
  const buttons = choices.map((choice, i) => h('button', { class: i ? 'choice' : 'choice first', click: choice.run }, h('kbd', {}, String(i + 1)), h('span', {}, choice.label), i === last && h('span', { class: 'esc' }, 'Esc')));
  const card = h(
    'div',
    { class: 'card', role: 'alertdialog' },
    heading,
    fold,
    h('div', { class: 'card-body' }, ...details),
    h('div', { class: 'card-choices' }, ...buttons, reply && h('label', { class: 'reply' }, h('kbd', {}, String(choices.length + 1)), input)),
  );
  card.ariaLabel = heading.textContent;
  card.tabIndex = -1;
  const shown = performance.now();
  card.addEventListener('keydown', (event) => {
    if (card.inert) return event.preventDefault();
    if ((event.target as HTMLElement).closest('.form-field')) {
      if (event.key === 'Escape') choices.at(-1)!.run();
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      return choices[0]!.run();
    }
    const typing = event.target === input;
    if (!typing && (event.repeat || performance.now() - shown < settle)) return event.preventDefault();
    if (card.classList.contains('folded')) return;
    if (event.key === 'Escape') choices.at(-1)!.run();
    if (event.isComposing || (typing && event.key === 'ArrowDown')) return;
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step) {
      const stops = [...card.querySelectorAll<HTMLElement>('.choice:not(:disabled), .card-reply')];
      const at = Math.max(0, stops.indexOf(document.activeElement as HTMLElement));
      event.preventDefault();
      stops[(at + step + stops.length) % stops.length]!.focus();
      return;
    }
    const at = Number(event.key) - 1;
    const choice = event.target === input || event.ctrlKey || event.altKey || buttons[at]?.disabled ? undefined : choices[at];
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
  const answered = (): number => questions.filter((q) => answers[q.question]).length;
  const skip = (): void => answer(false, { message: 'The user skipped the question.' });
  let current = 0;
  const count = h('span', { class: 'question-count' });
  const text = h('span', {});
  const next = (): void => {
    if (answered() === questions.length) answer(true, { answers });
    else show(questions.findIndex((q, i) => i > current && !answers[q.question]) + 1 || questions.findIndex((q) => !answers[q.question]) + 1);
  };
  const submit = h('button', { class: 'choice first question-submit', click: next }, text, count);
  const hint = h('div', { class: 'question-hint' });
  const tabs = questions.map((_, index) => h('button', { class: 'tab', role: 'tab', click: () => show(index + 1) }));
  const refresh = (): void => {
    const done = answered() === questions.length;
    const last = questions.every((q, i) => i === current || answers[q.question]);
    text.textContent = done || last ? (questions.length > 1 ? 'Submit answers' : 'Submit answer') : 'Next question';
    submit.disabled = !done && (!answers[questions[current]!.question] || last);
    count.textContent = !done && answered() ? `${answered()} of ${questions.length} answered` : '';
    hint.textContent = done ? 'Enter to submit · Esc to cancel' : 'Esc to cancel';
    tabs.forEach((tab, index) => {
      const question = questions[index]!;
      tab.classList.toggle('current', index === current);
      tab.setAttribute('aria-selected', String(index === current));
      tab.replaceChildren(answers[question.question] ? icon('check', 12) : h('i', { class: 'open-dot' }), question.header || `Question ${index + 1}`);
    });
  };
  const show = (position: number): void => {
    current = position - 1;
    sections.forEach((section, i) => (section.hidden = i !== current));
    refresh();
    (sections[current]!.querySelector<HTMLInputElement>('input:checked') ?? sections[current]!.querySelector('input'))?.focus();
  };
  const sections = questions.map((question, index) => {
    const group = h('div', { class: 'question', role: 'group', label: question.question }, h('div', { class: 'card-title' }, question.question));
    const typed = h('input', { class: 'card-reply', label: 'Other answer' });
    typed.placeholder = 'Type your answer';
    typed.hidden = true;
    const boxes = [...(question.options as CliEvent[]), { label: 'Other' }].map((option, i) => {
      const box = h('input');
      box.type = question.multiSelect ? 'checkbox' : 'radio';
      box.name = `question-${index}`;
      group.append(h('label', { class: 'option' }, h('kbd', {}, String(i + 1)), box, h('span', {}, h('span', { class: 'option-label' }, option.label), option.description && h('span', { class: 'muted' }, option.description))));
      return box;
    });
    const other = boxes.at(-1)!;
    const update = (): void => {
      typed.hidden = !other.checked;
      answers[question.question] = boxes
        .flatMap((box, i) => (!box.checked ? [] : box === other ? [typed.value.trim()] : [question.options[i].label as string]))
        .filter(Boolean)
        .join(', ');
      refresh();
    };
    boxes.forEach((box) =>
      box.addEventListener('change', () => {
        update();
        if (box === other && box.checked) typed.focus();
      }),
    );
    boxes.forEach((box) => box.addEventListener('click', (event) => event.detail && picked(box)));
    const picked = (box: HTMLInputElement): void => {
      if (!question.multiSelect && box !== other && answered() < questions.length) next();
    };
    typed.addEventListener('input', update);
    group.append(typed);
    return Object.assign(group, {
      pick: (number: number): void => {
        const box = boxes[number - 1];
        if (!box) return;
        box.focus();
        box.click();
        picked(box);
      },
    });
  });
  sections.forEach((section, i) => (section.hidden = i > 0));
  refresh();
  const fold = h('button', { class: 'ghost fold', label: 'Collapse', title: 'Collapse', click: () => fold.setAttribute('aria-expanded', String(!card.classList.toggle('folded'))) }, icon('down'));
  fold.ariaExpanded = 'true';
  const card = h(
    'div',
    { class: 'card question-card', role: 'alertdialog', label: 'Question' },
    questions.length > 1 && h('div', { class: 'tabs', role: 'tablist' }, ...tabs),
    fold,
    h('button', { class: 'ghost fold cancel', label: 'Cancel', title: 'Cancel', click: skip }, icon('close', 14)),
    h('div', { class: 'card-body' }, ...sections),
    h('div', { class: 'card-choices' }, submit),
    hint,
  );
  card.tabIndex = -1;
  const shown = performance.now();
  card.addEventListener('keydown', (event) => {
    const typing = event.target instanceof HTMLInputElement && event.target.classList.contains('card-reply');
    if (!typing && (event.repeat || performance.now() - shown < settle)) return event.preventDefault();
    if (card.classList.contains('folded')) return;
    if (event.key === 'Escape') skip();
    else if (event.key === 'Enter' && !event.isComposing && !submit.disabled && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      next();
    }
    else if (!typing && !event.ctrlKey && !event.altKey && /^[1-9]$/.test(event.key)) {
      event.preventDefault();
      sections[current]!.pick(Number(event.key));
    }
  });
  return card;
}
