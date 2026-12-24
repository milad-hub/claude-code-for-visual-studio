import { calm } from './dom.ts';

const space = 'http://www.w3.org/2000/svg';
type Box = [x: number, y: number, width: number, height: number];
const legs: Box[] = [[3, 7, 1, 3], [5, 7, 1, 3], [10, 7, 1, 3], [12, 7, 1, 3]];
const body: Box = [2, 0, 12, 8];
const arms: Box[] = [[0, 4, 2.1, 2], [13.9, 4, 2.1, 2]];
const eyes: Box[] = [[4, 2, 1, 2], [11, 2, 1, 2]];
const laptop: [Box, string][] = [[[-6.000, 4, 1, 1.200], 'lid'], [[-5.300, 5, 1, 1.200], 'lid'], [[-4.600, 6, 1, 1.200], 'lid'], [[-3.900, 7, 1, 1.200], 'lid'], [[-3.200, 8, 1, 1.200], 'lid'], [[-3.200, 9, 5.200, 1], 'base'], [[-1.600, 8.600, 3, .400], 'keys']];
const bubble: Box[] = [[1, 0, 9, 9], [0, 1, 11, 7], [3, 9, 3, 1], [3, 10, 1, 1]];
const hi: Box[] = [[3, 2, 1, 5], [4, 4, 1, 1], [5, 2, 1, 5], [7, 2, 1, 1], [7, 4, 1, 3]];
const acts = { stroll: 11_000, work: 10_000, greet: 2600 };
type Act = keyof typeof acts;

function box([x, y, width, height]: Box, part: string): SVGRectElement {
  const rect = document.createElementNS(space, 'rect');
  for (const [key, value] of Object.entries({ x, y, width, height, class: `mascot-${part}` })) rect.setAttribute(key, String(value));
  return rect;
}

export function mascot(): SVGSVGElement {
  const svg = document.createElementNS(space, 'svg');
  svg.setAttribute('viewBox', '0 0 16 10');
  svg.setAttribute('class', 'mascot');
  svg.setAttribute('aria-hidden', 'true');
  const top = document.createElementNS(space, 'g');
  top.setAttribute('class', 'mascot-top');
  top.append(box(body, 'body'), ...arms.map((arm, i) => box(arm, i ? 'arm right' : 'arm')), ...eyes.map((eye) => box(eye, 'eye')));
  const desk = document.createElementNS(space, 'g');
  desk.setAttribute('class', 'mascot-laptop');
  desk.append(...laptop.map(([part, name]) => box(part, name)));
  const say = document.createElementNS(space, 'g');
  say.setAttribute('class', 'mascot-say');
  const place = document.createElementNS(space, 'g');
  place.setAttribute('transform', 'translate(6.222 -11.111) scale(.8889)');
  place.append(...bubble.map((part) => box(part, 'bubble')), ...hi.map((part) => box(part, 'hi')));
  say.append(place);
  svg.append(...legs.map((leg) => box(leg, 'leg')), top, desk, say);
  return svg;
}

export function perch(place: HTMLElement): void {
  const figure = mascot();
  const cheer = (): void => {
    if (calm() || figure.getAnimations({ subtree: true }).some((a) => a.id === 'cheer')) return;
    figure.animate([{ translate: '0' }, { translate: '0 -9px' }, { translate: '0' }, { translate: '0 -4px' }, { translate: '0' }], { id: 'cheer', duration: 620, easing: 'ease-out' });
    for (const arm of figure.querySelectorAll('.mascot-arm')) arm.animate([{ transform: 'none' }, { transform: 'translateY(-3px)' }, { transform: 'none' }], { id: 'cheer', duration: 310, iterations: 2 });
  };
  figure.addEventListener('pointerenter', cheer);
  figure.addEventListener('click', cheer);
  place.replaceChildren(figure);
  let last: Act | null = null;
  const next = (): void => {
    const choices = (Object.keys(acts) as Act[]).filter((act) => act !== last);
    const act = last ? choices[Math.floor(Math.random() * choices.length)]! : 'stroll';
    if (place.hidden || document.hidden || calm()) return void setTimeout(next, 3000);
    last = place.dataset.act = act;
    setTimeout(() => {
      delete place.dataset.act;
      setTimeout(next, 2500 + Math.random() * 3500);
    }, acts[act]);
  };
  setTimeout(next, 2500);
}
