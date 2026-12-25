import { choiceCard } from './cards.ts';
import { h } from '../ui/dom.ts';
import { fieldsOf, safeLink, type Field, type FieldValue } from './fields.ts';
import type { CliEvent } from '../host.ts';

type Reply = (action: 'accept' | 'decline' | 'cancel', content?: Record<string, FieldValue>, link?: string) => void;
interface Drawn { el: HTMLElement; focus: () => void; problem: () => string; value: () => FieldValue | undefined }

export const isForm = (request: CliEvent): boolean => request.subtype === 'elicitation';

const local = (time: string): string => {
  const at = new Date(time);
  return isNaN(+at) ? '' : new Date(+at - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

function control(field: Field): Pick<Drawn, 'focus' | 'problem' | 'value'> & { parts: HTMLElement[] } {
  const start = field.start;
  if (field.kind === 'many') {
    const boxes = field.options.map(([value, title]) => {
      const box = h('input');
      box.type = 'checkbox';
      box.checked = Array.isArray(start) && start.includes(value);
      return { box, value, el: h('label', { class: 'form-option' }, box, title) };
    });
    const picked = (): string[] => boxes.filter((item) => item.box.checked).map((item) => item.value);
    const { min = 0, max = Infinity } = field;
    return {
      parts: boxes.map((item) => item.el),
      focus: () => boxes[0]!.box.focus(),
      problem: () => (picked().length < min && (field.required || picked().length) ? `Choose at least ${min}.` : picked().length > max ? `Choose at most ${max}.` : ''),
      value: () => (picked().length || field.required ? picked() : undefined),
    };
  }
  if (field.kind === 'one') {
    const blank = h('option', {}, field.required ? 'Choose…' : 'Not set');
    blank.value = '';
    const list = h('select', { class: 'dialog-select', label: field.title }, blank, ...field.options.map(([, title], i) => {
      const option = h('option', {}, title);
      option.value = String(i);
      return option;
    }));
    const at = field.options.findIndex(([value]) => value === start);
    list.value = at < 0 ? '' : String(at);
    list.required = field.required;
    return { parts: [list], focus: () => list.focus(), problem: () => list.validationMessage, value: () => (list.value ? field.options[Number(list.value)]![0] : undefined) };
  }
  const box = h('input', { class: field.kind === 'flag' ? '' : 'dialog-input', label: field.title });
  if (field.kind === 'flag') {
    box.type = 'checkbox';
    box.checked = start === true;
    return { parts: [h('label', { class: 'form-option' }, box, 'Yes')], focus: () => box.focus(), problem: () => '', value: () => box.checked };
  }
  box.required = field.required;
  box.autocomplete = 'off';
  if (field.kind === 'number') {
    box.type = 'number';
    box.step = field.whole ? '1' : 'any';
    if (field.min !== undefined) box.min = String(field.whole ? Math.ceil(field.min) : field.min);
    if (field.max !== undefined) box.max = String(field.max);
  } else {
    box.type = field.format;
    if (field.max !== undefined) box.maxLength = field.max;
  }
  if (start !== undefined) box.value = field.format === 'datetime-local' ? local(String(start)) : String(start);
  const short = (): boolean => field.kind === 'text' && !!box.value && [...box.value].length < (field.min ?? 0);
  return {
    parts: [box],
    focus: () => box.focus(),
    problem: () => box.validationMessage || (short() ? `Enter at least ${field.min} characters.` : ''),
    value: () => (!box.value ? undefined : field.kind === 'number' ? box.valueAsNumber : field.format === 'datetime-local' ? new Date(box.value).toISOString() : box.value),
  };
}

function draw(field: Field): Drawn {
  const { parts, ...rest } = control(field);
  const error = h('div', { class: 'form-problem', role: 'alert' });
  const el = h('div', { class: 'form-field', role: 'group', label: field.title }, h('div', { class: 'form-title' }, field.title, !field.required && field.kind !== 'flag' && h('span', { class: 'muted' }, ' (optional)')), field.hint && h('div', { class: 'muted' }, field.hint), ...parts, error);
  const problem = (): string => (error.textContent = rest.problem());
  el.addEventListener('input', () => error.textContent && problem());
  return { el, ...rest, problem };
}

export function formCard(request: CliEvent, reply: Reply): HTMLElement {
  const server = String(request.mcp_server_name ?? 'An MCP server');
  const title = [h('code', {}, server), ' asks you something'];
  const message = h('div', { class: 'form-message' }, String(request.message ?? ''));
  const decline = { label: 'Decline', run: () => reply('decline') };
  const rest = [decline, { label: 'Cancel', run: () => reply('cancel') }];
  if (request.mode === 'url') {
    const link = safeLink(request.url);
    if (!link) return choiceCard(title, [message, h('div', { class: 'form-link' }, String(request.url ?? '')), h('div', { class: 'form-problem' }, 'This address is not safe to open: only https addresses without a user name are allowed.')], [decline]);
    const [before, after] = [`${link.protocol}//`, link.href.slice(link.protocol.length + 2 + link.host.length)];
    return choiceCard(title, [message, h('div', { class: 'form-link' }, before, h('strong', {}, link.host), after), h('div', { class: 'muted' }, 'The page opens in your browser. Claude does not see what you enter there.')], [{ label: `Open ${link.host}`, run: () => reply('accept', undefined, link.href) }, ...rest]);
  }
  const fields = fieldsOf(request);
  if (!fields) return choiceCard(title, [message, h('div', { class: 'form-problem' }, 'This form has a kind of field that is not supported here.')], [decline]);
  const drawn = fields.map(draw);
  const send = (): void => {
    const wrong = drawn.filter((field) => field.problem());
    if (wrong[0]) return wrong[0].focus();
    reply('accept', Object.fromEntries(drawn.flatMap((field, i) => {
      const value = field.value();
      return value === undefined ? [] : [[fields[i]!.name, value]];
    })));
  };
  return choiceCard(title, [message, ...drawn.map((field) => field.el), fields.length > 0 && h('div', { class: 'muted' }, 'Your answers go to this server. Do not enter passwords.')], [{ label: fields.length ? 'Send' : 'Accept', run: send }, ...rest]);
}
