import { type Choice, choiceCard } from './cards.ts';
import { type Child, h } from '../ui/dom.ts';
import { fieldsOf, safeLink, type Field, type FieldValue } from './fields.ts';
import type { CliEvent } from '../host.ts';

type Reply = (action: 'accept' | 'decline' | 'cancel', content?: Record<string, FieldValue>, link?: string) => void;
interface Drawn { el: HTMLElement; focus: () => void; problem: () => string; value: () => FieldValue | undefined }

export const isForm = (request: CliEvent): boolean => request.subtype === 'elicitation';

const local = (time: string): string => {
  const at = new Date(time);
  return isNaN(+at) ? '' : new Date(+at - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

type Control = Pick<Drawn, 'focus' | 'problem' | 'value'> & { parts: HTMLElement[] };

function manyControl(field: Field): Control {
  const { start, required, min = 0, max = Infinity } = field;
  const boxes = field.options.map(([value, title]) => {
    const box = h('input');
    box.type = 'checkbox';
    box.checked = Array.isArray(start) && start.includes(value);
    return { box, value, el: h('label', { class: 'form-option' }, box, title) };
  });
  const picked = (): string[] => boxes.filter((item) => item.box.checked).map((item) => item.value);
  return {
    parts: boxes.map((item) => item.el),
    focus: () => boxes[0]!.box.focus(),
    problem: () => {
      const count = picked().length;
      if (count < min && (required || count)) return `Choose at least ${min}.`;
      return count > max ? `Choose at most ${max}.` : '';
    },
    value: () => (picked().length || required ? picked() : undefined),
  };
}

function oneControl(field: Field): Control {
  const blank = h('option', {}, field.required ? 'Choose…' : 'Not set');
  blank.value = '';
  const options = field.options.map(([, title], i) => {
    const option = h('option', {}, title);
    option.value = String(i);
    return option;
  });
  const list = h('select', { class: 'dialog-select', label: field.title }, blank, ...options);
  const at = field.options.findIndex(([value]) => value === field.start);
  list.value = at < 0 ? '' : String(at);
  list.required = field.required;
  return {
    parts: [list],
    focus: () => list.focus(),
    problem: () => list.validationMessage,
    value: () => (list.value ? field.options[Number(list.value)]![0] : undefined),
  };
}

function flagControl(field: Field): Control {
  const box = h('input', { label: field.title });
  box.type = 'checkbox';
  box.checked = field.start === true;
  return { parts: [h('label', { class: 'form-option' }, box, 'Yes')], focus: () => box.focus(), problem: () => '', value: () => box.checked };
}

function numberControl(field: Field): Control {
  const { min, max, whole } = field;
  const box = inputOf(field);
  box.type = 'number';
  box.step = whole ? '1' : 'any';
  if (min !== undefined) box.min = String(whole ? Math.ceil(min) : min);
  if (max !== undefined) box.max = String(max);
  if (field.start !== undefined) box.value = String(field.start);
  return { parts: [box], focus: () => box.focus(), problem: () => box.validationMessage, value: () => (box.value ? box.valueAsNumber : undefined) };
}

function textControl(field: Field): Control {
  const { format, min = 0, max, start } = field;
  const box = inputOf(field);
  const time = format === 'datetime-local';
  box.type = format;
  if (max !== undefined) box.maxLength = max;
  if (start !== undefined) box.value = time ? local(String(start)) : String(start);
  const short = (): boolean => !!box.value && [...box.value].length < min;
  const value = (): string => (time ? new Date(box.value).toISOString() : box.value);
  return {
    parts: [box],
    focus: () => box.focus(),
    problem: () => box.validationMessage || (short() ? `Enter at least ${min} characters.` : ''),
    value: () => (box.value ? value() : undefined),
  };
}

function inputOf(field: Field): HTMLInputElement {
  const box = h('input', { class: 'dialog-input', label: field.title });
  box.required = field.required;
  box.autocomplete = 'off';
  return box;
}

const controls = { many: manyControl, one: oneControl, flag: flagControl, number: numberControl, text: textControl };

function draw(field: Field): Drawn {
  const { parts, ...rest } = controls[field.kind](field);
  const error = h('div', { class: 'form-problem', role: 'alert' });
  const optional = !field.required && field.kind !== 'flag' && h('span', { class: 'muted' }, ' (optional)');
  const title = h('div', { class: 'form-title' }, field.title, optional);
  const hint = field.hint && h('div', { class: 'muted' }, field.hint);
  const el = h('div', { class: 'form-field', role: 'group', label: field.title }, title, hint, ...parts, error);
  const problem = (): string => (error.textContent = rest.problem());
  el.addEventListener('input', () => error.textContent && problem());
  return { el, ...rest, problem };
}

const problemText = (text: string): HTMLElement => h('div', { class: 'form-problem' }, text);

export function formCard(request: CliEvent, reply: Reply): HTMLElement {
  const server = String(request.mcp_server_name ?? 'An MCP server');
  const message = h('div', { class: 'form-message' }, String(request.message ?? ''));
  const decline = { label: 'Decline', run: () => reply('decline') };
  const cancel = { label: 'Cancel', run: () => reply('cancel') };
  const card = (details: Child[], accept?: Choice): HTMLElement =>
    choiceCard([h('code', {}, server), ' asks you something'], [message, ...details], accept ? [accept, decline, cancel] : [decline]);
  if (request.mode === 'url') return linkCard(request.url, reply, card);
  const fields = fieldsOf(request);
  if (!fields) return card([problemText('This form has a kind of field that is not supported here.')]);
  const drawn = fields.map(draw);
  const send = (): void => {
    const [wrong] = drawn.filter((field) => field.problem());
    if (wrong) return wrong.focus();
    const values = drawn.map((field, i) => [fields[i]!.name, field.value()] as const);
    reply('accept', Object.fromEntries(values.filter((pair): pair is [string, FieldValue] => pair[1] !== undefined)));
  };
  const warning = fields.length > 0 && h('div', { class: 'muted' }, 'Your answers go to this server. Do not enter passwords.');
  return card([...drawn.map((field) => field.el), warning], { label: fields.length ? 'Send' : 'Accept', run: send });
}

function linkCard(address: unknown, reply: Reply, card: (details: Child[], accept?: Choice) => HTMLElement): HTMLElement {
  const link = safeLink(address);
  if (!link) {
    const problem = 'This address is not safe to open: only https addresses without a user name are allowed.';
    return card([h('div', { class: 'form-link' }, String(address ?? '')), problemText(problem)]);
  }
  const start = `${link.protocol}//`;
  const shown = h('div', { class: 'form-link' }, start, h('strong', {}, link.host), link.href.slice(start.length + link.host.length));
  const note = h('div', { class: 'muted' }, 'The page opens in your browser. Claude does not see what you enter there.');
  return card([shown, note], { label: `Open ${link.host}`, run: () => reply('accept', undefined, link.href) });
}
