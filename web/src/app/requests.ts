import { mascot } from '../character/mascot.ts';
import { join } from '../chat/attachments.ts';
import { flaggedCard, isEdit, isFlagged, requestCard } from '../chat/cards.ts';
import { formCard, isForm } from '../chat/form.ts';
import { type CliEvent, post } from '../host.ts';
import { dialogName } from '../ui/dialog.ts';
import { reveal } from '../ui/dom.ts';
import { draft } from './draft.ts';
import { showNotice } from './notice.ts';
import { recall } from './queue.ts';
import { render, setDraft } from './render.ts';
import { scrollDown } from './scroll.ts';
import { model, nameOf, queue, requests, state } from './state.ts';
import { cards, input, menu, transcript } from './view.ts';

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
  card.focus();
  showNotice(problem);
}

function answerFlagged(id: string, request: CliEvent, choice?: 'retry_fallback' | 'edit_prompt'): void {
  if (choice !== 'retry_fallback') for (const item of [...queue]) recall(item, () => setDraft(join(draft(), item)));
  post({ kind: 'answer', id, allow: false, choice });
  requests.delete(id);
  if (choice === 'retry_fallback') transcript.retract(request.payload?.retractedMessageUuids);
  state.flaggedEnd = choice === 'retry_fallback' ? '' : choice === 'edit_prompt' ? 'edit' : 'stop';
  drawCards();
  render();
}

let previewed = '';

function previewEdit(id: string): void {
  if (id === previewed) return;
  if (previewed && !id) post({ kind: 'closePreview', id: previewed });
  if (id && !state.inEditorArea) post({ kind: 'previewEdit', id });
  previewed = id;
}

export function drawCards(): void {
  const first = requests.entries().next().value;
  previewEdit(first && isEdit(first[1]) ? first[0] : '');
  if (!first) {
    const had = cards.firstChild;
    cards.replaceChildren();
    if (had && !dialogName()) input.focus();
    return;
  }
  const [id, request] = first;
  if (cards.dataset.id === id && cards.firstChild) return;
  menu.close();
  cards.dataset.id = id;
  const card: HTMLElement = isFlagged(request)
    ? flaggedCard(nameOf(request.payload?.originalModel), nameOf(request.payload?.fallbackModel), (choice) => answerFlagged(id, request, choice))
    : isForm(request)
    ? formCard(request, (action, content, link) => {
        if (link) post({ kind: 'openLink', url: link });
        post({ kind: 'answerForm', id, action, content });
        requests.delete(id);
        drawCards();
        render();
      })
    : requestCard(id, request, state.solution, !!model()?.supportsAutoMode, (waits) => {
        if (waits) {
          card.inert = true;
          return;
        }
        requests.delete(id);
        drawCards();
        render();
      });
  reveal(card);
  cards.replaceChildren(card, ...(!isFlagged(request) && request.tool_name === 'AskUserQuestion' ? [mascot()] : []));
  if (!input.value && !dialogName()) card.focus();
  scrollDown();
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
