import { h } from '../ui/dom.ts';
import { renderMarkdown } from '../ui/markdown.ts';
import { takeComments } from './comments.ts';

const longest = 160;

function quoted(place: HTMLElement): string {
  const copy = place.cloneNode(true) as HTMLElement;
  for (const other of copy.querySelectorAll('ul, ol, button, .code-language')) other.remove();
  const text = copy.textContent.replace(/\s+/g, ' ').trim();
  return text.length > longest ? `${text.slice(0, longest)}…` : text;
}

function placesIn(el: HTMLElement): HTMLElement[] {
  for (const part of el.querySelectorAll(':scope > :not(ul, ol, hr)')) {
    const place = h('div');
    part.replaceWith(place);
    place.append(part);
  }
  return [...el.querySelectorAll<HTMLElement>(':scope > div, li')];
}

export interface Plan { el: HTMLElement; count: () => number; comments: () => string }

export function commentedPlan(text: string, changed: () => void): Plan {
  const el = h('div', { class: 'md plan-text' }, renderMarkdown(text));
  const said = placesIn(el).map((place) => ({ place, quote: quoted(place), text: '' })).filter(({ quote }) => quote);
  for (const one of said)
    takeComments(one.place, `Comment on ${one.quote}`, () => one.text, (next) => {
      one.text = next;
      changed();
    });
  const written = (): typeof said => said.filter((one) => one.text);
  return {
    el,
    count: () => written().length,
    comments: () => (written().length ? ['My comments on the plan:', ...written().map((one) => `> ${one.quote}\n\n${one.text}`)].join('\n\n') : ''),
  };
}
