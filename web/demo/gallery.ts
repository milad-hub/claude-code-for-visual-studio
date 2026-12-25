import { acts, entrances } from '../src/acts.ts';
import { names, perch } from '../src/mascot.ts';

const titles: Record<string, string> = { arrive: 'Parachute landing', peek: 'Peek over the box', greet: 'Hi', stroll: 'Stroll', work: 'Laptop', coffee: 'Coffee break', nap: 'Nap', bug: 'Bug hunt', juggle: 'Juggling', dance: 'Dance', jetpack: 'Jetpack', hat: 'Magic hat', skate: 'Skateboard', rain: 'Rain', weights: 'Weights', garden: 'Garden', plane: 'Paper plane' };
const drawn: Record<string, number> = { greet: 2400, stroll: 11_000, work: 10_000 };
const timeOf = (name: string): number => (acts[name] ?? entrances[name as keyof typeof entrances])?.time ?? drawn[name]!;
const wanted = new URLSearchParams(location.search);
const strip = wanted.get('strip');
const count = Number(wanted.get('count') ?? 12);

for (const [index, name] of (strip ? Array<string>(count).fill(strip) : names).entries()) {
  const cell = document.createElement('figure');
  const place = document.createElement('div');
  const box = document.createElement('div');
  const label = document.createElement('figcaption');
  place.className = 'perch';
  box.className = 'box';
  const at = (timeOf(name) * index) / count;
  label.textContent = strip ? `${Math.round(at)}` : titles[name]!;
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
