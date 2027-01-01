import { mascot } from '../character/mascot.ts';
import { join } from '../chat/attachments.ts';
import { flaggedCard, focusCard, isCommand, isEdit, isFlagged, isPlan, requestCard } from '../chat/cards.ts';
import { formCard, isForm } from '../chat/form.ts';
import { type CliEvent, type ConsultWish, post } from '../host.ts';
import { dialogName } from '../ui/dialog.ts';
import { h, reveal } from '../ui/dom.ts';
import { say } from '../ui/say.ts';
import { consults, settingsOf } from './advisers.ts';
import { draft } from './draft.ts';
import { showNotice } from './notice.ts';
import { recall } from './queue.ts';
import { render, setDraft } from './render.ts';
import { warningOnCard } from './same-file.ts';
import { nearBottom, scrollDown } from './scroll.ts';
import { model, nameOf, queue, requests, state } from './state.ts';
import { cards, consult, input, menu, transcript } from './view.ts';

export function onAnswered(id: string, problem?: string | null): void {
  if (!requests.has(id)) return;
  if (!problem) {
    requests.delete(id);
    drawCards();
    render();
    return;
  }
  const card = cards.querySelector<HTMLElement>('.card');
  if (cards.dataset.id !== id || !card) return;
  card.inert = false;
  focusCard(card);
  showNotice(problem);
}

const ends = { retry_fallback: '', edit_prompt: 'edit' } as const;

function answerFlagged(id: string, request: CliEvent, choice?: 'retry_fallback' | 'edit_prompt'): void {
  if (choice !== 'retry_fallback') for (const item of [...queue]) recall(item, () => setDraft(join(draft(), item)));
  post({ kind: 'answer', id, allow: false, choice });
  requests.delete(id);
  if (choice === 'retry_fallback') transcript.retract(request.payload?.retractedMessageUuids);
  state.flaggedEnd = choice ? ends[choice] : 'stop';
  drawCards();
  render();
}

let previewed = '';

function previewEdit(id: string, opens = false): void {
  if (id === previewed) return;
  if (previewed && !id) post({ kind: 'closePreview', id: previewed });
  if (id && opens && !state.inEditorArea) post({ kind: 'previewEdit', id });
  previewed = id;
}

function answered(id: string): void {
  requests.delete(id);
  drawCards();
  render();
}

function cardOf(id: string, request: CliEvent): HTMLElement {
  if (isFlagged(request)) {
    const { originalModel, fallbackModel } = request.payload ?? {};
    return flaggedCard(nameOf(originalModel), nameOf(fallbackModel), (choice) => answerFlagged(id, request, choice));
  }
  if (isForm(request))
    return formCard(request, (action, content, link) => {
      if (link) post({ kind: 'openLink', url: link });
      post({ kind: 'answerForm', id, action, content });
      answered(id);
    });
  const context = { solution: state.solution, auto: !!model()?.supportsAutoMode, ...(consults() && { consult: planWish }) };
  const card: HTMLElement = requestCard(id, request, context, (waits, instead) => {
    if (instead) changed = { ...request, command: instead, run: state.run };
    if (waits) card.inert = true;
    else answered(id);
  });
  return card;
}

function planWish(): ConsultWish {
  consult.asked({ action: 'plan', text: '' });
  return { action: 'plan', ...settingsOf('plan') };
}

let changed: CliEvent | null = null;

export function isWritten(request: CliEvent): boolean {
  if (!changed || !isCommand(request)) return false;
  const { agent_id, command, run, tool_name } = changed;
  changed = null;
  const same = run === state.run && request.tool_name === tool_name && request.agent_id === agent_id && request.input?.command === command;
  return same && !request.input.dangerouslyDisableSandbox;
}

export function clearRequests(): void {
  requests.clear();
  changed = null;
}

const longestAbout = 400;

function aboutCard(card: HTMLElement): string {
  const text = [...card.querySelectorAll('.card-warning, .card-body > .muted, .detail-box pre')].map((el) => el.textContent.trim()).join('. ');
  return text.length > longestAbout ? `${text.slice(0, longestAbout)}…` : text;
}

function mayTakeFocus(): boolean {
  const at = document.activeElement;
  return !dialogName() && (at === input || !at?.matches('input, textarea'));
}

function introduce(card: HTMLElement): void {
  card.ariaDescription = aboutCard(card);
  if (!input.value && mayTakeFocus()) focusCard(card);
  else say(`Claude asks: ${card.ariaLabel}. ${card.ariaDescription}`);
}

export function drawCards(): void {
  const first = requests.entries().next().value;
  const [asked, about] = first ?? ['', {}];
  previewEdit(isEdit(about) || isPlan(about) ? asked : '', isEdit(about));
  if (!first) {
    const had = cards.firstChild;
    cards.replaceChildren();
    if (had && mayTakeFocus()) input.focus();
    return;
  }
  const [id, request] = first;
  if (cards.dataset.id === id && cards.firstChild) return;
  const follow = nearBottom();
  menu.close();
  cards.dataset.id = id;
  const card = cardOf(id, request);
  const warning = warningOnCard(request.tool_use_id);
  if (warning) card.querySelector('.card-body')?.prepend(h('div', { class: 'card-warning' }, warning));
  reveal(card);
  cards.replaceChildren(card, ...(!isFlagged(request) && request.tool_name === 'AskUserQuestion' ? [mascot()] : []));
  introduce(card);
  if (follow) scrollDown();
}

export function closeRewind(): void {
  state.rewinding = null;
  drawCards();
}

export function leftRewind(): boolean {
  if (state.rewinding?.restoring) showNotice('Wait until the files are restored.');
  else if (state.rewinding) closeRewind();
  return !state.rewinding;
}
