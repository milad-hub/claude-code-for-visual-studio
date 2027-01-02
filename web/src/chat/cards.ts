import { direct } from '../ui/direction.ts';
import { h, type Child } from '../ui/dom.ts';
import { post, type CliEvent, type ConsultWish } from '../host.ts';
import { icon } from '../ui/icons.ts';
import { say } from '../ui/say.ts';
import { changeCount, diff, hunksOf, type Hunk } from './diff.ts';
import { build, isPart, split } from './parts.ts';
import { commentedPlan } from './plan.ts';
import { block, fromUser, isOpinion, summarize } from './tools.ts';

export interface Choice { label: string; run: () => void }

const settle = 500;
const places: Record<string, string> = {
  session: 'this session',
  localSettings: 'in this project',
  projectSettings: 'in this project, for the whole team',
  userSettings: 'in every project',
};
const rulePlaces: Record<string, string> = {
  ...places,
  localSettings: 'for this project (just you)',
  projectSettings: 'for this project (the whole team)',
  userSettings: 'for every project',
};
const shells = new Set(['Bash', 'PowerShell']);

export const isCommand = (request: CliEvent): boolean => shells.has(request.tool_name);

function ruleText(rule: CliEvent): string {
  if (!rule.ruleContent) return rule.toolName;
  return shells.has(rule.toolName) ? rule.ruleContent : `${rule.toolName}(${rule.ruleContent})`;
}

function suggestionLabel(suggestion: CliEvent): string | null {
  const { type, mode, behavior, destination } = suggestion;
  const place = places[destination];
  if (!place) return null;
  if (type === 'setMode') return mode === 'acceptEdits' ? `allow all edits and deletes ${place}` : `switch to ${mode} mode ${place}`;
  if (type === 'addRules' && behavior === 'allow') return `allow ${suggestion.rules.map(ruleText).join(', ')} ${rulePlaces[destination]}`;
  return type === 'addDirectories' ? `allow access to ${suggestion.directories.join(', ')} ${place}` : null;
}

function alwaysLabel(suggestions: CliEvent[] | undefined): string | null {
  if (!suggestions?.length) return null;
  const labels = suggestions.map(suggestionLabel);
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
export const isPlan = (request: CliEvent): boolean => request.tool_name === 'ExitPlanMode';

const around = 2;

const editedText = {
  changed: 'You changed this edit in the editor. Yes uses your text.',
  same: '',
  closed: 'The editor window is closed, so your changes are gone. Yes uses Claude’s edit.',
};

export function drawEdited(card: Element, state: keyof typeof editedText): void {
  const note = card.querySelector('.card-edited');
  const text = card.querySelector('.plan-text') ? editedText[state].replaceAll('edit.', 'plan.').replace('this edit', 'this plan') : editedText[state];
  if (note) note.textContent = text;
  say(text);
  for (const box of card.querySelectorAll<HTMLInputElement>('.part input')) box.disabled = state === 'changed';
  const parts = card.querySelector('.card-parts');
  parts?.classList.toggle('off', state === 'changed');
  parts?.dispatchEvent(new Event('edited'));
}

const signed = (sign: string, lines: string[]): string[] => lines.map((line) => sign + line);

type PartsChanged = (hunks: Hunk[], taken: number, all: number, typed: boolean) => void;

function partsOf(id: string, input: CliEvent, path: string | undefined, changed: PartsChanged): HTMLElement | null {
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
    const lines = [...signed(' ', above?.slice(-around) ?? []), ...hunk.lines, ...signed(' ', below?.slice(0, around) ?? [])];
    list.append(h('div', { class: 'part' }, h('label', {}, box, `Part ${boxes.length} of ${all}`), diff([{ ...hunk, lines }], path)));
  }
  return list;
}

export interface Offers { solution: string; auto: boolean; consult?: () => ConsultWish }
interface Extra { consult?: ConsultWish; always?: boolean; mode?: string; message?: string; answers?: Record<string, string> }
type Answer = (allow: boolean, extra?: Extra) => void;
type Done = (waits: boolean, instead?: string) => void;

export function requestCard(id: string, request: CliEvent, { solution, auto, consult }: Offers, done: Done): HTMLElement {
  const input = request.input ?? {};
  const answer: Answer = (allow, extra) => {
    post({ kind: 'answer', id, allow, ...extra });
    done(allow && (isEdit(request) || isPlan(request)));
  };
  if (request.tool_name === 'AskUserQuestion' && Array.isArray(input.questions) && input.questions.length) return questionCard(input.questions, answer);
  if (isPlan(request)) return planCard(id, input, auto, answer, consult);
  const own = request.mcp_server?.source === 'sdk';
  if (own && request.tool_name === 'mcp__visual-studio__get_debug_values') return valuesCard(input, answer);
  if (own && isOpinion(request.tool_name)) return consultCard(input, answer);
  if (own && request.tool_name === 'mcp__visual-studio__build') return buildCard(request, input, solution, answer);
  if (isCommand(request))
    return commandCard(request, input, answer, (command) => {
      const message = fromUser(`I changed this command. Run exactly this one instead, with the same tool:\n\n${command}`);
      post({ kind: 'answer', id, allow: false, message });
      done(false, command);
    });
  const hunks = hunksOf(request.tool_name, input);
  return hunks.length ? editCard(id, request, input, hunks, answer) : toolCard(request, input, own, answer);
}

function permissionCard(title: Child[], details: Child[], always: string | null, reason: string | undefined, answer: Answer): HTMLElement {
  return choiceCard(
    title,
    [...details, reason && h('div', { class: 'muted' }, reason)],
    [
      { label: 'Yes', run: () => answer(true) },
      ...(always ? [{ label: always, run: () => answer(true, { always: true }) }] : []),
      { label: 'No', run: () => answer(false) },
    ],
    (text) => answer(false, { message: fromUser(text) }),
  );
}

function buildCard(request: CliEvent, input: CliEvent, solution: string, answer: Answer): HTMLElement {
  const always = alwaysLabel(request.permission_suggestions)?.replace(request.tool_name, 'building') ?? null;
  const target = h('code', {}, String(input.project || solution || 'the solution'));
  return permissionCard(
    [input.rebuild === true ? 'Rebuild ' : 'Build ', target, ' in Visual Studio?'],
    [h('div', { class: 'muted' }, 'A build can run scripts and tools of the project.')],
    always,
    request.decision_reason,
    answer,
  );
}

function commandCard(request: CliEvent, input: CliEvent, answer: Answer, change: (command: string) => void): HTMLElement {
  const box = h('textarea', { label: 'Command' });
  box.value = String(input.command);
  const original = box.value;
  const typed = (): string => (box.isConnected && box.value !== original ? box.value.trim() : '');
  const shown = block('RUN', original);
  const refresh = (): void => {
    const [yes, ...others] = [...card.querySelectorAll<HTMLButtonElement>('.choice')];
    yes!.querySelector('span')!.textContent = typed() ? 'Tell Claude to run this instead' : 'Yes';
    yes!.disabled = !box.value.trim();
    if (always) others[0]!.disabled = box.value !== original;
  };
  box.addEventListener('input', refresh);
  box.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      box.value = original;
      box.closest('.form-field')!.replaceWith(shown);
      refresh();
      edit.hidden = false;
      edit.focus();
    }
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.shiftKey || yesIsOff()))) event.stopPropagation();
  });
  const yesIsOff = (): boolean => !box.value.trim();
  const edit = h('button', { class: 'edit-command', click: () => {
    shown.replaceWith(h('div', { class: 'form-field' }, box));
    edit.hidden = true;
    box.focus();
  } }, 'Edit');
  const always = alwaysLabel(request.permission_suggestions);
  const card = permissionCard(
    [`Allow this ${request.tool_name === 'Bash' ? 'bash' : request.tool_name} command?`],
    [
      input.description && h('div', { class: 'muted' }, input.description),
      h('div', { class: 'detail-box command-box' }, shown, edit),
      input.dangerouslyDisableSandbox === true && h('div', { class: 'card-warning' }, 'This command runs outside the sandbox.'),
    ],
    always,
    request.decision_reason,
    (allow, extra) => (allow && typed() ? change(typed()) : answer(allow, extra)),
  );
  return card;
}

function toolCard(request: CliEvent, input: CliEvent, own: boolean, answer: Answer): HTMLElement {
  const summary = summarize(request.tool_name, input, own);
  return permissionCard(
    [`Allow ${summary.name} `, summary.text && h('code', {}, summary.text), '?'],
    [h('div', { class: 'detail-box' }, block('IN', JSON.stringify(input, null, 2))), isEdit(request) && editedNote()],
    alwaysLabel(request.permission_suggestions),
    request.decision_reason,
    answer,
  );
}

const editedNote = (): HTMLElement => h('div', { class: 'card-edited' });

function editCard(id: string, request: CliEvent, input: CliEvent, hunks: Hunk[], answer: Answer): HTMLElement {
  const summary = summarize(request.tool_name, input);
  const always = alwaysLabel(request.permission_suggestions);
  const changed = h('span', { class: 'card-count' });
  const count = (counted: Hunk[]): void => {
    const { added, removed } = changeCount(counted);
    changed.replaceChildren();
    if (added) changed.append(h('span', { class: 'added' }, `+${added}`));
    if (removed) changed.append(h('span', { class: 'removed' }, `−${removed}`));
  };
  const chosen: PartsChanged = (taken, some, all, typed) => {
    count(taken);
    const accept = [...card.querySelectorAll<HTMLButtonElement>('.choice')].slice(0, always ? 2 : 1);
    accept[0]!.querySelector('span')!.textContent = typed || some === all ? 'Yes' : `Yes, ${some} of ${all} parts`;
    for (const button of accept) button.disabled = !typed && !some;
  };
  count(hunks);
  const parts = request.tool_name === 'Edit' ? partsOf(id, input, summary.path, chosen) : null;
  const folder = summary.path?.replace(/[\\/]?[^\\/]*$/, '');
  const everywhere = [input, ...(input.edits ?? [])].some((edit: CliEvent) => edit.replace_all);
  const open = { class: 'open-diff', title: 'Open the change in the editor', click: () => post({ kind: 'previewEdit', id }) };
  const card = permissionCard(
    [summary.name === 'Write' ? 'Write ' : 'Make this edit to ', summary.text && h('button', open, h('code', {}, summary.text)), '? ', changed],
    [
      folder && h('div', { class: 'muted folder' }, folder),
      everywhere && h('div', { class: 'muted' }, 'Replaces every match in this file.'),
      parts ?? diff(hunks, summary.path),
      isEdit(request) && editedNote(),
    ],
    always,
    request.decision_reason,
    answer,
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
    (text) => answer(false, { message: fromUser(text) }),
  );
}

function consultCard(input: CliEvent, answer: Answer): HTMLElement {
  const who = [input.provider, input.model, input.effort].filter(Boolean).join(', ');
  const changes = String(input.changes ?? '');
  const what = input.name ? `about “${input.name}”` : `to ${asksTo[String(input.action)] ?? asksTo.ask}`;
  return choiceCard(
    ['Let Claude ask ', h('code', {}, who), ` ${what}?`],
    [
      h('div', { class: 'detail-box' }, block('ASKS', String(input.question)), changes && block('FILES', changes)),
      changes && h('div', { class: 'muted' }, 'Your changes in these files are sent too.'),
      input.about && h('div', { class: 'muted' }, String(input.about)),
    ],
    [
      { label: 'Yes', run: () => answer(true) },
      { label: `Yes, and ${input.provider} again in this chat${input.withChanges ? ', with my changes' : ''}`, run: () => answer(true, { always: true }) },
      { label: 'No', run: () => answer(false, { message: 'The user said no. Go on without it.' }) },
    ],
    (text) => answer(false, { message: fromUser(text) }),
  );
}

const asksTo: Record<string, string> = {
  ask: 'answer a question',
  plan: 'check the plan',
  review: 'review the code',
  final: 'do a final review',
  cause: 'find the cause',
  research: 'do research',
};

function planCard(id: string, input: CliEvent, auto: boolean, answer: Answer, consult?: () => ConsultWish): HTMLElement {
  const accept = (label: string, mode: string): Choice => ({ label, run: () => answer(true, { mode }) });
  const refuse = (text = '', wish?: ConsultWish): void => {
    const said = [plan.comments(), text].filter(Boolean).join('\n\n');
    if (wish) return answer(false, { message: fromUser([consultFirst, said].filter(Boolean).join('\n\n')), consult: wish });
    answer(false, said ? { message: fromUser(said) } : {});
  };
  const plan = commentedPlan(String(input.plan ?? ''), () => {
    const count = plan.count();
    const choices = [...card.querySelectorAll<HTMLButtonElement>('.choice')];
    const no = choices.pop()!;
    if (consult) choices.pop();
    for (const yes of choices) yes.disabled = count > 0;
    no.querySelector('span')!.textContent = count ? `No, send ${count} comment${count === 1 ? '' : 's'}` : keep;
  });
  const keep = 'No, keep planning';
  const open = h('button', { class: 'open-plan', click: () => post({ kind: 'previewEdit', id }) }, 'Open in editor');
  const card = choiceCard(
    'Accept this plan?',
    [plan.el, editedNote()],
    [
      auto ? accept('Yes, and use auto mode', 'auto') : accept('Yes, and accept edits automatically', 'acceptEdits'),
      accept('Yes, and manually approve edits', 'default'),
      ...(consult ? [{ label: 'No, consult another AI first', run: () => refuse('', consult()) }] : []),
      { label: keep, run: () => refuse() },
    ],
    refuse,
  );
  card.querySelector('.card-title')!.after(open);
  return card;
}

const consultFirst = 'I want a second opinion on this plan first. Get it, take over the points that hold, then show me the plan again.';

const typedIn = (event: Event): boolean => (event.target as HTMLElement).matches('.card-reply');

function isWriting(event: KeyboardEvent, before: boolean): boolean {
  if (/^(?:Arrow\w+|Tab|Escape)$/.test(event.key)) return false;
  const shortcut = (event.ctrlKey || event.altKey) && !event.getModifierState('AltGraph');
  return before || (/^[^1-9 ]$/u.test(event.key) && !shortcut);
}

export function focusCard(card: HTMLElement): void {
  const options = card.classList.contains('folded') ? [] : [...card.querySelectorAll<HTMLInputElement>('.question:not([hidden]) input')];
  (options.find((option) => option.checked) ?? options[0] ?? card).focus();
}

function listen(card: HTMLElement, onKey: (event: KeyboardEvent) => void): void {
  const shown = performance.now();
  const isNew = (): boolean => performance.now() - shown < settle;
  card.tabIndex = -1;
  const early = (event: MouseEvent): void => {
    if (!event.detail || !isNew()) return;
    event.preventDefault();
    event.stopPropagation();
  };
  card.addEventListener('click', early, true);
  let writing = false;
  card.addEventListener('pointerdown', () => (writing = false));
  card.addEventListener('keydown', (event) => {
    const typing = typedIn(event) || (event.target as HTMLElement).closest('.form-field, .line-comment');
    const tooEarly = event.repeat || isNew();
    if (!typing) writing = isWriting(event, writing);
    if (card.inert || (!typing && (tooEarly || (writing && /^(?:Enter|[1-9])$/.test(event.key))))) event.preventDefault();
    else if (!card.classList.contains('folded')) onKey(event);
  });
}

function foldButton(label: string): HTMLElement {
  const toggle = (): void => fold.setAttribute('aria-expanded', String(!fold.closest('.card')!.classList.toggle('folded')));
  const fold = h('button', { class: 'ghost fold', label, title: label, click: toggle }, icon('down'));
  fold.ariaExpanded = 'true';
  return fold;
}

function moveFocus(card: HTMLElement, by: number): void {
  const stops = [...card.querySelectorAll<HTMLElement>('.choice:not(:disabled), .card-reply')];
  const at = Math.max(0, stops.indexOf(document.activeElement as HTMLElement));
  stops[(at + by + stops.length) % stops.length]!.focus();
}

const arrows: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

export function choiceCard(title: string | Child[], details: Child[], choices: Choice[], reply?: (text: string) => void): HTMLElement {
  const input = h('input', { class: 'card-reply', label: 'Tell Claude what to do instead' });
  input.placeholder = 'Tell Claude what to do instead';
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing && input.value.trim()) reply?.(input.value.trim());
  });
  const heading = h('div', { class: 'card-title' }, ...(typeof title === 'string' ? [title] : title));
  const last = choices.length - 1;
  const buttons = choices.map(({ label, run }, i) => {
    const esc = i === last && h('span', { class: 'esc' }, 'Esc');
    return h('button', { class: i ? 'choice' : 'choice first', click: run }, h('kbd', {}, String(i + 1)), h('span', {}, label), esc);
  });
  const card = h(
    'div',
    { class: 'card', role: 'alertdialog' },
    heading,
    foldButton('Fold'),
    h('div', { class: 'card-body' }, ...details),
    h('div', { class: 'card-choices' }, ...buttons, reply && h('label', { class: 'reply' }, h('kbd', {}, String(choices.length + 1)), input)),
  );
  card.ariaLabel = heading.textContent;
  const take = (event: Event, act: () => void): void => {
    event.preventDefault();
    act();
  };
  const onNumber = (event: Event, number: number): void => {
    if (reply && number === choices.length + 1) take(event, () => input.focus());
    else if (choices[number - 1] && !buttons[number - 1]!.disabled) take(event, choices[number - 1]!.run);
  };
  listen(card, (event) => {
    if ((event.target as HTMLElement).closest('.line-comment')) return;
    if (event.key === 'Escape') return choices[last]!.run();
    if (event.isComposing) return;
    if ((event.target as HTMLElement).closest('.form-field')) {
      if (event.key === 'Enter') take(event, choices[0]!.run);
      return;
    }
    const typing = typedIn(event);
    if (typing && event.key === 'ArrowDown') return;
    const step = arrows[event.key];
    if (step) take(event, () => moveFocus(card, step));
    else if (event.target === card && event.key === 'Enter') onNumber(event, 1);
    else if (!typing && !event.ctrlKey && !event.altKey) onNumber(event, Number(event.key));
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
    const finish = questions.length > 1 ? 'Submit answers' : 'Submit answer';
    text.textContent = done || last ? finish : 'Next question';
    submit.disabled = !done && (!answers[questions[current]!.question] || last);
    count.textContent = !done && answered() ? `${answered()} of ${questions.length} answered` : '';
    hint.textContent = `Enter to ${done ? 'submit' : 'select'} · Esc to cancel`;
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
    focusCard(card);
  };
  const sections = questions.map((question, index) => {
    const group = h('div', { class: 'question', role: 'group', label: question.question }, h('div', { class: 'card-title' }, question.question));
    direct(group, [question.question, ...(question.options as CliEvent[]).flatMap(({ label, description }) => [label, description])].join('\n'));
    const typed = h('input', { class: 'card-reply', label: 'Other answer' });
    typed.placeholder = 'Type your answer';
    typed.hidden = true;
    const boxes = [...(question.options as CliEvent[]), { label: 'Other' }].map((option, i) => {
      const box = h('input');
      box.type = question.multiSelect ? 'checkbox' : 'radio';
      box.name = `question-${index}`;
      const about = option.description && h('span', { class: 'muted' }, option.description);
      const label = h('span', {}, h('span', { class: 'option-label' }, option.label), about);
      group.append(h('label', { class: 'option' }, h('kbd', {}, String(i + 1)), box, label));
      return box;
    });
    const other = boxes.at(-1)!;
    const update = (): void => {
      typed.hidden = !other.checked;
      const said = (box: HTMLInputElement, i: number): string => (box === other ? typed.value.trim() : question.options[i].label);
      answers[question.question] = boxes
        .map((box, i) => (box.checked ? said(box, i) : ''))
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
      take: (at: EventTarget | null): void => {
        const box = boxes.find((one) => one === at) ?? boxes[0]!;
        if (at === typed) return;
        box.focus();
        box.click();
        if (!question.multiSelect && box !== other) next();
      },
      step: (by: number): boolean => {
        const at = boxes.indexOf(document.activeElement as HTMLInputElement);
        if (!question.multiSelect || at < 0) return false;
        boxes[(at + by + boxes.length) % boxes.length]!.focus();
        return true;
      },
    });
  });
  sections.forEach((section, i) => (section.hidden = i > 0));
  refresh();
  const card = h(
    'div',
    { class: 'card question-card', role: 'alertdialog', label: `Question: ${questions[0]!.question}` },
    questions.length > 1 && h('div', { class: 'tabs', role: 'tablist' }, ...tabs),
    foldButton('Collapse'),
    h('button', { class: 'ghost fold cancel', label: 'Cancel', title: 'Cancel', click: skip }, icon('close', 14)),
    h('div', { class: 'card-body' }, ...sections),
    h('div', { class: 'card-choices' }, submit),
    hint,
  );
  listen(card, (event) => {
    const section = sections[current]!;
    if (event.key === 'Escape') skip();
    else if (event.key === 'Enter' && !event.isComposing && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      if (!answers[questions[current]!.question]) section.take(event.target);
      else if (!submit.disabled) next();
    } else if (arrows[event.key] && section.step(arrows[event.key]!)) event.preventDefault();
    else if (!typedIn(event) && !event.ctrlKey && !event.altKey && /^[1-9]$/.test(event.key)) {
      event.preventDefault();
      section.pick(Number(event.key));
    }
  });
  return card;
}
