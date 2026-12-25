import { acts, entrances } from '../src/acts.ts';
import { names, perch } from '../src/mascot.ts';

const titles: Record<string, string> = { arrive: 'Parachute landing', peek: 'Peek over the box', greet: 'Hi', stroll: 'Stroll', work: 'Laptop', coffee: 'Coffee break', nap: 'Nap', bug: 'Bug hunt', juggle: 'Juggling', dance: 'Dance', jetpack: 'Jetpack', hat: 'Magic hat', skate: 'Skateboard', rain: 'Rain', weights: 'Weights', garden: 'Garden', plane: 'Paper plane' };
const drawn: Record<string, number> = { greet: 2400, stroll: 11_000, work: 10_000 };
const timeOf = (name: string): number => (acts[name] ?? entrances[name as keyof typeof entrances])?.time ?? drawn[name]!;
const entering: Record<string, string> = { arrive: 'When the panel opens', greet: 'After it arrives on the welcome screen', peek: 'In later new sessions, and first in a quiet chat' };
const sections: [title: string, detail: string, names: string[]][] = [
  ['Entrances', 'How it arrives and says hello.', ['arrive', 'peek', 'greet']],
  ['Welcome screen and quiet chats', 'Plays in a new session, and in a chat after a quiet minute.', names.filter((name) => !entering[name] && !acts[name]?.high)],
  ['Welcome screen only', 'Needs more height, so it stays out of chats.', names.filter((name) => acts[name]?.high)],
];
const wanted = new URLSearchParams(location.search);
const strip = wanted.get('strip');
const count = Number(wanted.get('count') ?? 12);

function show(name: string, index: number): void {
  const cell = document.createElement('figure');
  const place = document.createElement('div');
  const box = document.createElement('div');
  const label = document.createElement('figcaption');
  place.className = 'perch';
  box.className = 'box';
  const at = (timeOf(name) * index) / count;
  label.textContent = strip ? `${Math.round(at)}` : titles[name]!;
  if (!strip && entering[name]) label.append(Object.assign(document.createElement('small'), { textContent: entering[name] }));
  cell.append(place, box, label);
  document.body.append(cell);
  perch(place);
  const start = (): boolean => place.dispatchEvent(new CustomEvent('act', { detail: name }));
  start();
  if (!strip) setInterval(start, timeOf(name) + 1200);
  else for (const animation of place.getAnimations({ subtree: true })) {
    animation.pause();
    animation.currentTime = at;
  }
}

if (strip) Array<string>(count).fill(strip).forEach(show);
else for (const [title, detail, listed] of sections) {
  const head = document.createElement('header');
  head.append(Object.assign(document.createElement('h2'), { textContent: title }), Object.assign(document.createElement('p'), { textContent: detail }));
  document.body.append(head);
  listed.forEach(show);
}
