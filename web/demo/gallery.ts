import { acts } from '../src/character/acts.ts';
import { names, perch, timeOf } from '../src/character/mascot.ts';
import { about, occasions } from '../src/character/occasions.ts';

const titles: Record<string, string> = { arrive: 'Parachute landing', peek: 'Peek over the box', greet: 'Hi', stroll: 'Stroll', work: 'Laptop', coffee: 'Coffee break', nap: 'Nap', bug: 'Bug hunt', juggle: 'Juggling', dance: 'Dance', jetpack: 'Jetpack', hat: 'Magic hat', skate: 'Skateboard', rain: 'Rain', weights: 'Weights', garden: 'Garden', plane: 'Paper plane', duck: 'Rubber duck debugging', gum: 'Bubble gum', fishing: 'Fishing', paint: 'Painting', snow: 'Snowman', guitar: 'Guitar', ghost: 'Friendly ghost', butterfly: 'Butterfly', balloon: 'Balloon ride', rocket: 'Rocket launch', vacuum: 'Robot vacuum', dominoes: 'Dominoes', pizza: 'Pizza', basket: 'Basketball', server: 'Server on fire', hula: 'Hula hoop', camp: 'Campfire', puppy: 'Puppy', cube: 'Puzzle cube', snail: 'Snail race', rope: 'Jump rope', book: 'Good book', ...Object.fromEntries(Object.entries(about).map(([name, [title]]) => [name, title])) };
const entering: Record<string, string> = { arrive: 'Once, when the panel first opens', greet: 'Once, after it lands', peek: 'Once, in the first quiet chat' };
const dates: Record<string, string> = { newyear: 'December 31 and January 1', lunar: 'First two days of the Chinese calendar', valentine: 'February 14', leapday: 'February 29', pi: 'March 14', patrick: 'March 17', suri: 'Eve of the last Wednesday before Nowruz', nowruz: 'First two days of the Persian calendar', sizdah: '13 Farvardin', eid: 'First two days of Shawwal', easter: 'Easter Sunday and Monday', april: 'April 1', earth: 'April 22', moonday: 'July 20', programmer: 'Day 256 of the year', pirate: 'September 19', autumn: 'Day 15 of the eighth Chinese month', diwali: 'Listed for 2026 to 2035', halloween: 'October 30 and 31', thanksgiving: 'Fourth Thursday of November', hanukkah: 'Eight days from 25 Kislev', yalda: '30 Azar and 1 Dey', christmas: 'December 24 to 26', friday: 'Every Friday the 13th' };
const sections: [title: string, detail: string, names: string[]][] = [
  ['Entrances', 'How it arrives and says hello. This page repeats everything; in the panel it rests for 20 seconds before each act.', ['arrive', 'peek', 'greet']],
  ['Welcome screen and quiet chats', 'Plays in a new session, and in a chat after 30 quiet seconds, with a rest of 20 seconds before each act.', names.filter((name) => !entering[name] && !occasions[name] && !acts[name]?.high)],
  ['Welcome screen only', 'Needs more height, so it stays out of chats. One of these plays once, 20 seconds after the entrance.', names.filter((name) => acts[name]?.high)],
  ['Special days', 'Plays on the welcome screen on these days: right after the entrance, again when the panel is shown or a new session starts, and then every third time.', Object.keys(dates)],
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
  const when = entering[name] ?? dates[name];
  if (!strip && when) label.append(Object.assign(document.createElement('small'), { textContent: when }));
  cell.append(place, box, label);
  document.body.append(cell);
  perch(place);
  const start = (): boolean => place.dispatchEvent(new CustomEvent('act', { detail: name }));
  start();
  if (!strip) setInterval(start, timeOf(name) + 4000);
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
