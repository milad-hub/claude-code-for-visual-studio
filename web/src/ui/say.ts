import { byId, h } from './dom.ts';

const pause = 100;
let waiting: string[] = [];

export function say(text: string): void {
  const said = text.replace(/\s+/g, ' ').trim();
  if (!said || waiting.push(said) > 1) return;
  setTimeout(() => {
    byId('spoken').replaceChildren(...waiting.map((line) => h('p', {}, line)));
    waiting = [];
  }, pause);
}
