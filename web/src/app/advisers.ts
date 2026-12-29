import { allActions, choiceFor, type ConsultAction, type ConsultWish, readWish } from '../chat/consult.ts';
import { type Adviser, type AdviserModel, type ConsultChoice, type ConsultOwn, type ConsultSettings, post } from '../host.ts';
import { prefer, preferences, readPreferences, state } from './state.ts';

const claude: Adviser = { id: 'claude', name: 'Claude', about: '', installed: true };
let found: Adviser[] = [claude];
const listed = new Map<string, { models?: AdviserModel[]; problem?: string; detail?: string }>();
const asked = new Set<string>();

export const consults = (): boolean => !!preferences.consult?.on;
export const settingsOf = (action: string): ConsultChoice => choiceFor(preferences.consult, action);
export const ownActions = (): ConsultOwn[] => preferences.consult?.own ?? [];
export const actions = (): ConsultAction[] => allActions(ownActions());
export const wishOf = (text: string): ConsultWish | null => (consults() ? readWish(text, actions()) : null);
export const actionLabel = (action: string): string => actions().find(({ id }) => id === action)?.label ?? 'Second opinion';

export function advisers(): Adviser[] {
  const own = state.models.filter(({ value }) => value !== 'default');
  const models = own.map(({ value, displayName, supportedEffortLevels }) => ({ id: value, name: displayName, efforts: supportedEffortLevels ?? [] }));
  return found.map((adviser) => ({ ...adviser, ...(adviser.id === 'claude' ? { models } : listed.get(adviser.id)) }));
}

export const loadsModels = (id: string): boolean => asked.has(id);

export function loadModels(id: string, again = false, model?: string): void {
  if (id === 'claude' || asked.has(id) || (!again && listed.get(id)?.models)) return;
  asked.add(id);
  post({ kind: 'adviserModels', provider: id, model });
}

export type Listed = { provider: string; models?: AdviserModel[]; problem?: string; detail?: string };

export function setModels({ provider, models, problem, detail }: Listed): void {
  asked.delete(provider);
  listed.set(provider, problem ? { problem, detail } : { models: models ?? [] });
}

export const forgetModels = (id: string): boolean => listed.delete(id);

export function setAdvisers(items: Adviser[]): void {
  found = items;
}

export function change(settings: ConsultSettings): void {
  prefer({ consult: { ...preferences.consult, ...settings } });
  tell();
}

export function letConsult(self: boolean): void {
  state.consultSelf = self;
  tell();
}

export function saveAction(old: string | undefined, made?: ConsultOwn): void {
  const { [old ?? '']: choice, ...choices } = preferences.consult?.actions ?? {};
  const own = ownActions();
  const next = old ? own.flatMap((action) => (action.id === old ? (made ?? []) : action)) : [...own, ...(made ? [made] : [])];
  change({ own: next, actions: { ...choices, ...(made && choice && { [made.id]: choice }) } });
}

export function choose(action: string, choice?: ConsultChoice): void {
  change({ actions: { ...preferences.consult?.actions, [action]: choice } });
}

const tell = (): void => post({ kind: 'setConsult', consult: { ...preferences.consult, self: state.consultSelf } });

export function followOthers(changed: () => void): void {
  window.addEventListener('storage', (event) => {
    if (event.key !== 'preferences') return;
    const { consult } = readPreferences();
    if (JSON.stringify(consult) === JSON.stringify(preferences.consult)) return;
    preferences.consult = consult;
    tell();
    changed();
  });
}
