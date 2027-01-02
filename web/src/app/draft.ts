import { type Attachment, isPicture, type Message, token, used } from '../chat/attachments.ts';
import { DraftKeeper } from '../chat/kept.ts';
import { picture, showPasted } from '../chat/prompt.ts';
import { direct } from '../ui/direction.ts';
import { byId, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { attached, preferences, state } from './state.ts';
import { cards, input, transcript } from './view.ts';

const chips = byId('chips');
const tint = byId('tint');
export const drafts = new DraftKeeper();
export const openSessionId = (): string => state.restoring || (transcript.empty ? '' : state.sessionId);
export const draft = (): Message => ({ text: input.value, files: used(input.value, attached) });
export const suggestion = (): string =>
  preferences.suggestions === false || state.busy || state.away || !state.ready || input.value || cards.firstChild ? '' : state.suggestion;

export function insert(text: string): void {
  if (!text) return;
  const before = input.value.slice(0, input.selectionStart);
  input.setRangeText(before && !/\s$/.test(before) ? ` ${text}` : text, input.selectionStart, input.selectionEnd, 'end');
  input.focus();
}

let shownChips: Attachment[] = [];

export function drawChips(change: (message: Message) => void): void {
  const { files } = draft();
  if (files.length === shownChips.length && files.every((file, i) => file === shownChips[i])) return;
  const remove = (file: Attachment): void => {
    change({ text: input.value.replaceAll(`${token(file.name)} `, '').replaceAll(token(file.name), ''), files: attached.filter((other) => other !== file) });
    input.focus();
  };
  const unfold = (file: Attachment): void => {
    const link = token(file.name);
    const end = input.value.indexOf(link) + file.text!.length;
    change({ text: input.value.replaceAll(link, () => file.text!), files: attached.filter((other) => other !== file) });
    input.focus();
    input.setSelectionRange(end, end);
  };
  const about = (file: Attachment): HTMLElement[] => {
    if (file.text === undefined) return [h('span', { class: 'chip-name' }, file.name)];
    return [
      h('button', { class: 'chip-name', title: 'Show the text', click: () => showPasted(file) }, file.name),
      h(
        'button',
        { class: 'ghost', label: `Turn ${file.name} into normal text`, title: 'Turn into normal text', click: () => unfold(file) },
        icon('expand', 12),
      ),
    ];
  };
  chips.hidden = !files.length;
  chips.replaceChildren(
    ...files.map((file) =>
      h(
        'span',
        { class: shownChips.includes(file) ? 'chip' : 'chip added-now' },
        isPicture(file) ? picture(file) : icon('file', 14),
        ...about(file),
        h('button', { class: 'ghost', label: `Remove ${file.name}`, click: () => remove(file) }, icon('close', 12)),
      ),
    ),
  );
  shownChips = files;
}

export function drawDirection(): void {
  const suggested = suggestion();
  const typed = input.value || suggested;
  for (const el of [input, tint, byId('suggestion')]) direct(el, typed);
}

export function drawTint(): void {
  const command = (preferences.consult?.on ? /^\/(?:btw|consult)(?=\s|$)/ : /^\/btw(?=\s|$)/).exec(input.value)?.[0];
  tint.hidden = !command || input.scrollTop > 4;
  tint.textContent = command ?? '';
  if (tint.hidden) return;
  const { paddingLeft, paddingRight, paddingTop } = getComputedStyle(input);
  const end = input.offsetLeft + input.clientWidth - parseFloat(paddingRight) - tint.offsetWidth;
  tint.style.left = `${input.dir ? end : input.offsetLeft + parseFloat(paddingLeft)}px`;
  tint.style.top = `${input.offsetTop + parseFloat(paddingTop) - input.scrollTop}px`;
}
