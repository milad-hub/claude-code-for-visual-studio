import type { Adviser, AdviserModel, ConsultChoice } from '../host.ts';

const effortNames: Record<string, string> = { '': 'Default', xhigh: 'Extra high' };
export const effortName = (effort: string): string => effortNames[effort] ?? effort.charAt(0).toUpperCase() + effort.slice(1);
export const modelOf = (adviser: Adviser | undefined, choice: ConsultChoice): AdviserModel | undefined =>
  adviser?.models?.find(({ id }) => id === choice.model);

export function choiceText(advisers: Adviser[], choice: ConsultChoice): string {
  const adviser = advisers.find(({ id }) => id === choice.provider);
  const model = modelOf(adviser, choice)?.name ?? choice.model;
  return [adviser?.name ?? choice.provider, model, choice.effort && effortName(choice.effort)].filter(Boolean).join(', ');
}
