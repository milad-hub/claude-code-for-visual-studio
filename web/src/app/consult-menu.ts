import { choiceText, effortName, modelOf } from '../chat/consult-choice.ts';
import { type ConsultAction, firstChoice } from '../chat/consult.ts';
import { withQuote } from '../chat/quote-text.ts';
import { type Adviser, type ConsultChoice, type OwnAdviser, post } from '../host.ts';
import { byId, h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { type Group, type Item } from '../ui/menu.ts';
import {
  actions, advisers, change, choose, consults, forgetModels, type Listed, loadModels, loadsModels, ownActions, setAdvisers, setModels, settingsOf,
} from './advisers.ts';
import { consultWith, toggleConsult, toggleConsultSelf } from './consult.ts';
import { effortRow } from './models.ts';
import { mostActions, OwnActionForm } from './own-action.ts';
import { OwnAdviserForm } from './own-adviser.ts';
import { flip, knob } from './settings.ts';
import { preferences, state } from './state.ts';
import { consult, input, menu } from './view.ts';

interface Page { title: string; groups: () => Group[]; form?: OwnActionForm | OwnAdviserForm; filter?: HTMLInputElement }
type Save = (choice: ConsultChoice) => void;

const adviserForm = (): OwnAdviserForm | null => {
  const form = trail.at(-1)?.form;
  return form instanceof OwnAdviserForm ? form : null;
};
const usualText = 'Same as usual';
const fewModels = 12;
const head = h('div', { class: 'menu-top' });
let trail: Page[] = [];
let waiting = false;

const usual = (): ConsultChoice => preferences.consult?.choice ?? firstChoice;
const adviserOf = (choice: ConsultChoice): Adviser | undefined => advisers().find(({ id }) => id === choice.provider);
const withNext = (text: string): Node => h('span', { class: 'menu-next' }, h('span', {}, text), icon('right', 12));

function draw(way?: number): void {
  const page = trail.at(-1)!;
  const back = trail.length > 1 && h('button', { class: 'ghost', title: 'Back (Esc)', label: 'Back', click: goBack }, icon('left', 14));
  if (way !== undefined) {
    head.replaceChildren(...(back ? [back] : []), page.title, ...(page.filter ? [page.filter] : []));
    menu.turn(page.groups(), way);
  } else if (!page.form) menu.update(page.groups());
}

function open(page: Page): void {
  trail = [page];
  post({ kind: 'advisers' });
  loadModels(usual().provider);
  menu.open(
    { kind: 'consult', label: page.title, groups: page.groups(), top: head, refresh: () => draw(), back: goBack, closed: () => input.focus() },
    byId('commands'),
  );
  draw(0);
}

function go(page: Page): void {
  trail.push(page);
  draw(1);
  page.form?.focus();
  focusFilter();
}

function focusFilter(): void {
  const filter = trail.at(-1)?.filter;
  if (filter && !filter.hidden) filter.focus();
}

function goBack(): boolean {
  if (trail.length < 2) return false;
  trail.pop();
  draw(-1);
  return true;
}

const listOf = (title: string, items: () => Item[]): Page => ({ title, groups: () => [{ items: items() }] });

const addRow: Item = {
  label: 'Add your own AI',
  detail: 'A local model, your own server or a command',
  right: h('span', { class: 'menu-plus' }, icon('plus', 12)),
  keepOpen: true,
  run: () => edit(),
};

const addAction: Item = {
  label: 'Add your own action',
  detail: 'For example UI design or security',
  right: h('span', { class: 'menu-plus' }, icon('plus', 12)),
  keepOpen: true,
  run: () => editAction(),
};
const addActions = (): Item[] => (ownActions().length < mostActions ? [addAction] : []);

function editAction(id?: string): void {
  const old = ownActions().find((action) => action.id === id);
  const form = new OwnActionForm(old, () => {
    if (id) goBack();
    goBack();
  });
  go({ title: old?.name ?? 'Add your own action', form, groups: () => [{ body: form.el, items: [] }] });
}

function providers(get: () => ConsultChoice, set: Save): Page {
  const row = (adviser: Adviser): Item => ({
    label: adviser.name,
    detail: adviser.about,
    tip: adviser.about,
    checked: adviser.id === get().provider,
    keepOpen: true,
    run: () => {
      if (adviser.id !== get().provider) set({ provider: adviser.id });
      loadModels(adviser.id);
      goBack();
    },
  });
  const found = (): Adviser[] => advisers().filter(({ id, installed }) => installed || id === get().provider);
  return listOf('Which AI', () => [...found().map(row), addRow]);
}

function modelRows(get: () => ConsultChoice, set: Save): Item[] {
  const { provider, model } = get();
  const adviser = adviserOf(get());
  const rows = [{ id: '', name: 'Default model' }, ...(adviser?.models ?? [])].map(({ id, name }): Item => ({
    label: name,
    checked: id === (model ?? ''),
    keepOpen: true,
    run: () => {
      set({ provider, ...(id && { model: id }) });
      if (adviser?.models?.some((known) => known.id === id && !known.efforts)) loadModels(provider, true, id);
      goBack();
    },
  }));
  if (loadsModels(provider)) return adviser?.models ? rows : [...rows, { label: 'Loading models…', quiet: true }];
  const { problem, detail } = adviser ?? {};
  const tip = [problem, detail].filter(Boolean).join(' ');
  const failed: Item = { label: 'No list of models', detail: problem, tip, right: 'Try again', keepOpen: true, run: () => load(provider) };
  return problem ? [...rows, failed] : rows;
}

function modelPage(get: () => ConsultChoice, set: Save): Page {
  const filter = h('input', { class: 'menu-filter', label: 'Search models' });
  filter.placeholder = 'Search models';
  filter.addEventListener('input', () => menu.search(filter.value));
  const page = listOf('Which model', () => {
    const rows = modelRows(get, set);
    filter.hidden = rows.length <= fewModels;
    return rows;
  });
  return { ...page, filter };
}

function load(provider: string): void {
  loadModels(provider, true);
  draw();
}

function modelText(adviser: Adviser | undefined, choice: ConsultChoice): string {
  if (loadsModels(choice.provider) && !adviser?.models) return 'Loading models…';
  return modelOf(adviser, choice)?.name ?? choice.model ?? 'Default model';
}

function ownOf({ id, name, own }: Adviser): OwnAdviser[] {
  return own ? [{ id, name, ...own }] : [];
}

function edit(adviser?: Adviser): void {
  const all = advisers().flatMap(ownOf);
  const item: OwnAdviser = (adviser && ownOf(adviser)[0]) ?? { id: `own-${crypto.randomUUID()}`, name: '', type: 'server', place: '' };
  const store = (items: OwnAdviser[]): void => {
    forgetModels(item.id);
    waiting = true;
    post({ kind: 'saveOwnAdvisers', items });
  };
  const others = all.filter(({ id }) => id !== item.id);
  const form = new OwnAdviserForm(item, {
    save: (made) => store(adviser ? all.map((old) => (old.id === made.id ? made : old)) : [...all, made]),
    remove: adviser && (() => store(others)),
    test: (made) => post({ kind: 'tryAdviser', item: made }),
  });
  go({ title: adviser ? adviser.name : 'Add your own AI', form, groups: () => [{ body: form.el, items: [] }] });
}

export function onAdvisers({ items, problem }: { items: Adviser[]; problem?: string }): void {
  setAdvisers(items);
  const saved = waiting && !problem;
  waiting = false;
  if (problem) adviserForm()?.tell(problem, true);
  if (menu.kind !== 'consult') return;
  if (saved && adviserForm()) goBack();
  else menu.refresh();
}

export function onModels(message: Listed): void {
  setModels(message);
  if (menu.kind !== 'consult') return;
  menu.refresh();
  focusFilter();
}

export const onTried = ({ models, problem, detail }: Listed): void =>
  adviserForm()?.tried(models, problem && [problem, detail].filter(Boolean).join(' '));

function choiceRows(key: string, get: () => ConsultChoice, set: Save): Item[] {
  const choice = get();
  const adviser = adviserOf(choice);
  const model = modelOf(adviser, choice);
  const pickModel = (): void => {
    loadModels(choice.provider, true, choice.model);
    go(modelPage(get, set));
  };
  const pick = (effort: string): void => {
    set({ provider: choice.provider, ...(choice.model && { model: choice.model }), ...(effort && { effort }) });
    draw();
  };
  return [
    { label: 'AI', right: withNext(adviser?.name ?? choice.provider), tip: adviser?.about, keepOpen: true, run: () => go(providers(get, set)) },
    { label: 'Model', right: withNext(modelText(adviser, choice)), detail: adviser?.problem, keepOpen: true, run: pickModel },
    ...(model?.efforts?.length ? [effortRow({ key, levels: model.efforts, current: choice.effort ?? '', name: effortName, pick, empty: true })] : []),
  ];
}

export function changeConsult(action: string, what: 'ai' | 'model'): void {
  open(settings);
  const page = actions().find(({ id }) => id === action);
  const [get, set]: [() => ConsultChoice, Save] = own(action)
    ? [() => own(action) ?? usual(), (choice) => choose(action, choice)]
    : [usual, (choice) => change({ choice })];
  if (page && own(action)) go(actionPage(page));
  loadModels(get().provider, true, get().model);
  go(what === 'model' ? modelPage(get, set) : providers(get, set));
}

const own = (action: string): ConsultChoice | undefined => preferences.consult?.actions?.[action];

function actionPage({ id, label, about }: ConsultAction): Page {
  const edits: Item[] = ownActions().some((action) => action.id === id)
    ? [{ label: 'Edit this action', right: withNext(''), keepOpen: true, run: () => editAction(id) }]
    : [];
  return {
    title: label,
    groups: () => [
      {
        title: about,
        items: [
          {
            label: usualText,
            detail: choiceText(advisers(), usual()),
            right: knob(!own(id)),
            keepOpen: true,
            run: () => flip(() => choose(id, own(id) ? undefined : usual())),
          },
          ...edits,
        ],
      },
      ...(own(id) ? [{ title: 'Only for this action', items: choiceRows(id, () => own(id) ?? usual(), (choice) => choose(id, choice)) }] : []),
    ],
  };
}

const inUse = (id: string): boolean => consults() && usual().provider === id;

function adviserPage({ id, name, about }: Adviser): Page {
  const use = (): void => {
    consultWith(usual().provider === id ? usual() : { provider: id });
    loadModels(id);
  };
  const offer = (): Item => ({
    label: 'Use this AI',
    detail: consults() ? 'For every action without its own choice' : 'Switches Consult on too',
    keepOpen: true,
    run: use,
  });
  return {
    title: name,
    groups: () => [
      { body: h('div', { class: 'menu-about' }, about), items: [inUse(id) ? { label: 'Your usual AI', checked: true } : offer()] },
      ...(inUse(id) ? [{ title: 'Settings', items: choiceRows('usual', usual, (choice) => change({ choice })).slice(1) }] : []),
    ],
  };
}

const foundRow = (adviser: Adviser): Item => ({
  label: adviser.name,
  detail: adviser.about,
  tip: adviser.about,
  right: withNext((adviser.own && 'Edit') || (inUse(adviser.id) && 'In use') || ''),
  keepOpen: true,
  run: () => (adviser.own ? edit(adviser) : go(adviserPage(adviser))),
});

const settings: Page = {
  title: 'Consult settings',
  groups: () => [
    {
      title: 'Consult',
      items: [
        {
          label: 'Consult another AI',
          tip: 'Claude writes the question, checks the answer and does the work. The other AI only gives its opinion',
          right: knob(consults()),
          keepOpen: true,
          run: toggleConsult,
        },
        ...(consults()
          ? [
              {
                label: 'Let Claude suggest a consult',
                detail: 'It asks you first',
                tip: 'Only in this chat, like the switch in the message box. Claude shows you the question and waits for your yes',
                right: knob(state.consultSelf),
                keepOpen: true,
                run: toggleConsultSelf,
              },
            ]
          : []),
      ],
    },
    ...(consults()
      ? [
          { title: 'Usual AI', items: choiceRows('usual', usual, (choice) => change({ choice })) },
          {
            title: 'Per action',
            items: [...actions().map((action): Item => {
              const choice = own(action.id);
              return {
                label: action.label,
                detail: action.about,
                right: withNext(choice ? choiceText(advisers(), choice) : usualText),
                keepOpen: true,
                run: () => {
                  if (choice) loadModels(choice.provider);
                  go(actionPage(action));
                },
              };
            }), ...addActions()],
          },
        ]
      : []),
    { title: 'Found on this computer', items: [...advisers().filter(({ installed }) => installed).map(foundRow), addRow] },
  ],
};

export const openConsultSettings = (): void => open(settings);

const asks: Page = {
  title: 'Consult another AI',
  groups: () => [
    {
      items: actions().map(({ id, label, about }): Item => ({
        label,
        detail: about,
        right: choiceText(advisers(), settingsOf(id)),
        run: () => write(id),
      })),
    },
    { items: [...addActions(), { label: 'Consult settings', right: withNext(''), keepOpen: true, run: () => go(settings) }] },
  ],
};

function write(action: string, text = ''): void {
  const words = action === 'ask' ? '' : `${action} `;
  const old = /^\/\S*$/.test(input.value.trim()) ? '' : input.value;
  input.value = `/consult ${words}${text ? withQuote(text, old) : old}`;
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
  input.dispatchEvent(new Event('input'));
}

export function openConsult(action?: string, text = ''): void {
  if (consult.busy) return consult.open();
  if (action) write(action, text);
  else open(asks);
}
