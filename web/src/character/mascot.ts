import { acts, entrances } from './acts.ts';
import { calm } from '../ui/dom.ts';
import { inks, type Act, type Key, type Pose, type Prop, type Track } from './motion.ts';
import { about, daysOn, occasion, occasions } from './occasions.ts';

const space = 'http://www.w3.org/2000/svg';
type Box = [x: number, y: number, width: number, height: number];
const legs: Box[] = [[3, 7, 1, 3], [5, 7, 1, 3], [10, 7, 1, 3], [12, 7, 1, 3]];
const body: Box = [2, 0, 12, 8];
const arms: Box[] = [[0, 4, 2.1, 2], [13.9, 4, 2.1, 2]];
const eyes: Box[] = [[4, 2, 1, 2], [11, 2, 1, 2]];
const laptop: [Box, string][] = [
  [[-6.0, 4, 1, 1.2], 'lid'],
  [[-5.3, 5, 1, 1.2], 'lid'],
  [[-4.6, 6, 1, 1.2], 'lid'],
  [[-3.9, 7, 1, 1.2], 'lid'],
  [[-3.2, 8, 1, 1.2], 'lid'],
  [[-3.2, 9, 5.2, 1], 'base'],
  [[-1.6, 8.6, 3, 0.4], 'keys'],
];
const bubble: Box[] = [[1, 0, 9, 9], [0, 1, 11, 7], [3, 9, 3, 1], [3, 10, 1, 1]];
const hi: Box[] = [[3, 2, 1, 5], [4, 4, 1, 1], [5, 2, 1, 5], [7, 2, 1, 1], [7, 4, 1, 3]];
const unit = 2.25;
const entrance = ['arrive', 'greet', 'peek'];
const pause = 20_000;
const margin = 22;
const drawn: Record<string, number> = { greet: 2400, stroll: 11_000, work: 10_000 };
const parts: Record<string, string> = {
  all: '.mascot-all',
  hop: '.mascot-hop',
  top: '.mascot-top',
  left: '.mascot-arm:not(.right)',
  right: '.mascot-arm.right',
  eyes: '.mascot-eye',
  odd: '.mascot-leg:nth-child(odd)',
  even: '.mascot-leg:nth-child(even)',
};
const rest: Required<Pose> = { x: 0, y: 0, r: 0, sx: 1, sy: 1, o: 1 };

type Stage = 'welcome' | 'chat' | null;
const scripted: Record<string, Act> = { ...entrances, ...acts, ...occasions };
export const names = [...Object.keys(drawn), ...Object.keys(scripted)];
export const timeOf = (name: string): number => scripted[name]?.time ?? drawn[name]!;

function box([x, y, width, height]: Box, part: string): SVGRectElement {
  const rect = document.createElementNS(space, 'rect');
  for (const [key, value] of Object.entries({ x, y, width, height, class: `mascot-${part}` })) rect.setAttribute(key, String(value));
  return rect;
}

function group(part: string): SVGGElement {
  const g = document.createElementNS(space, 'g');
  g.setAttribute('class', `mascot-${part}`);
  return g;
}

function drawProp({ at: [x, y], art, origin = [x + art[0]!.length / 2, y + art.length] }: Prop): SVGGElement {
  const g = group('prop');
  g.style.transformOrigin = `${origin[0]}px ${origin[1]}px`;
  art.forEach((row, line) => {
    for (const run of row.matchAll(/([^.])\1*/g)) {
      const rect = box([x + run.index, y + line, run[0].length, 1], 'ink');
      rect.style.fill = inks[run[1]!]!;
      g.append(rect);
    }
  });
  return g;
}

function frames({ keys, smooth }: Track, time: number, hidden: boolean): Keyframe[][] {
  const base = { ...rest, o: hidden ? 0 : 1 };
  const used = new Set(keys.flatMap(([, pose]) => Object.keys(pose)));
  const kinds: [string[], (pose: Required<Pose>) => Keyframe][] = [
    [['x', 'y'], (pose) => ({ translate: `${pose.x}px ${pose.y}px`, composite: 'add' })],
    [['r'], (pose) => ({ rotate: `${pose.r}deg` })],
    [['sx', 'sy'], (pose) => ({ scale: `${pose.sx} ${pose.sy}` })],
    [['o'], (pose) => ({ opacity: pose.o })],
  ];
  return kinds.filter(([names]) => names.some((name) => used.has(name))).map(([, style]) => {
    let pose = base;
    const list = keys.map(([at, change, ease = 'linear']: Key) => ({
      ...style((pose = { ...pose, ...change })),
      offset: at / time,
      easing: smooth ? ease : 'steps(1, end)',
    }));
    const first = { ...style(base), offset: 0, easing: 'steps(1, end)' };
    return [first, ...list, { ...style(pose), offset: 1 }];
  });
}

export function mascot(): SVGSVGElement {
  const svg = document.createElementNS(space, 'svg');
  svg.setAttribute('viewBox', '0 0 16 10');
  svg.setAttribute('class', 'mascot');
  svg.setAttribute('aria-hidden', 'true');
  const [all, hop, top] = [group('all'), group('hop'), group('top')];
  top.append(box(body, 'body'), ...arms.map((arm, i) => box(arm, i ? 'arm right' : 'arm')), ...eyes.map((eye) => box(eye, 'eye')));
  const desk = group('laptop');
  desk.append(...laptop.map(([part, name]) => box(part, name)));
  const say = group('say');
  const place = document.createElementNS(space, 'g');
  place.setAttribute('transform', 'translate(6.222 -11.111) scale(.8889)');
  place.append(...bubble.map((part) => box(part, 'bubble')), ...hi.map((part) => box(part, 'hi')));
  say.append(place);
  hop.append(...legs.map((leg) => box(leg, 'leg')), top);
  all.append(hop);
  svg.append(all, desk, say);
  return svg;
}

function shuffled(from: string[]): string[] {
  const list = [...from];
  for (let i = list.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1));
    [list[i], list[other]] = [list[other]!, list[i]!];
  }
  return list;
}

export function perch(place: HTMLElement): (stage: Stage) => void {
  const doll = mascot();
  let stage: Stage = null;
  let turn = 0;
  const entered = new Set<string>();
  let deck: string[] = [];
  let played = 0;
  let tall = false;
  let special = 0;
  let clear = (): void => {};
  const label = (): void => {
    const today = daysOn(new Date()).map((name) => about[name]!);
    doll.dataset.tip = today.map(([title]) => title).join(' and ');
    doll.dataset.hint = today.map(([, text]) => text).join('\n');
  };
  const stop = (): void => {
    turn++;
    clear();
  };
  const perform = ({ time, props = {}, tracks }: Act): (() => void) => {
    const made = new Map(Object.entries(props).map(([name, prop]) => [name, drawProp(prop)]));
    for (const [name, prop] of Object.entries(props)) {
      const home = prop.on ? doll.querySelector(parts[prop.on]!)! : doll;
      if (prop.behind) home.prepend(made.get(name)!);
      else home.append(made.get(name)!);
    }
    const running = tracks((place.clientWidth - margin) / unit - 16).flatMap((track) => {
      const prop = made.get(track.part);
      const targets = prop ? [prop] : [...doll.querySelectorAll(parts[track.part]!)];
      return frames(track, time, !!prop).flatMap((list) => targets.map((target) => target.animate(list, { duration: time, id: 'act' })));
    });
    return () => {
      for (const animation of running) animation.cancel();
      for (const prop of made.values()) prop.remove();
    };
  };
  const play = (name: string): Promise<void> => new Promise((done) => {
    const act = scripted[name];
    const finish = act ? perform(act) : () => {};
    place.dataset.act = name;
    label();
    const timer = setTimeout(() => clear(), timeOf(name));
    clear = () => {
      clear = () => {};
      clearTimeout(timer);
      finish();
      delete place.dataset.act;
      done();
    };
  });
  const next = (): string => {
    const today = stage === 'welcome' && ++played % 3 === 0 && occasion(new Date(), special++);
    if (today) return today;
    if (stage === 'welcome' && !tall) {
      tall = true;
      return shuffled(Object.keys(acts).filter((name) => acts[name]!.high))[0]!;
    }
    if (!deck.length) deck = shuffled([...Object.keys(acts).filter((name) => !acts[name]!.high), 'stroll', 'work']);
    return deck.pop()!;
  };
  const live = async (...first: string[]): Promise<void> => {
    stop();
    const mine = turn;
    const wait = (time: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, time));
    let rested = first.length > 0;
    while (mine === turn) {
      if (document.hidden || calm()) {
        if (first.some((name) => entered.has(name))) first.length = 0;
        rested = first.length > 0;
        await wait(1000);
      } else if (!rested) {
        rested = true;
        await wait(pause);
      } else {
        const name = first.shift() ?? next();
        if (entrance.includes(name)) for (const other of [name, ...first]) entered.add(other);
        rested = first.length > 0;
        await play(name);
      }
    }
  };
  const begin = (): void => {
    played = 0;
    const today = stage === 'welcome' && occasion(new Date(), special++);
    void live(...(stage === 'chat' ? ['peek'] : ['arrive', 'greet']).filter((name) => !entered.has(name)), ...(today ? [today] : []));
  };
  const cheer = (): void => {
    if (calm() || place.dataset.act || doll.getAnimations({ subtree: true }).some((a) => a.id === 'cheer')) return;
    doll.animate([{ translate: '0' }, { translate: '0 -9px' }, { translate: '0' }, { translate: '0 -4px' }, { translate: '0' }], {
      id: 'cheer',
      duration: 620,
      easing: 'ease-out',
    });
    for (const arm of doll.querySelectorAll('.mascot-arm'))
      arm.animate([{ transform: 'none' }, { transform: 'translateY(-3px)' }, { transform: 'none' }], { id: 'cheer', duration: 310, iterations: 2 });
  };
  doll.addEventListener('pointerenter', cheer);
  doll.addEventListener('click', () => void (calm() || live(next())));
  place.addEventListener('act', (event) => void live((event as CustomEvent<string>).detail));
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => stage && begin());
  document.addEventListener('visibilitychange', () => stage && !document.hidden && !place.dataset.act && begin());
  place.replaceChildren(doll);
  return (now) => {
    if (now === stage) return;
    stage = now;
    place.hidden = !now;
    if (!now) return stop();
    label();
    begin();
  };
}
