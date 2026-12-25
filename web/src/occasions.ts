import { holidays } from './holidays.ts';
import { along, beat, blink, colored, falling, glide, hold, leap, linear, rising, shown, springy, squash, star, swing, wearing, type Act, type Key, type Track } from './motion.ts';

type Day = [month: string, day: number];

const calendars = new Map<string, Intl.DateTimeFormat>();

function inCalendar(date: Date, calendar: string): Day {
  if (!calendars.has(calendar)) calendars.set(calendar, new Intl.DateTimeFormat(`en-u-ca-${calendar}-nu-latn`, { month: 'numeric', day: 'numeric' }));
  const parts = calendars.get(calendar)!.formatToParts(date);
  const value = (type: string): string => parts.find((part) => part.type === type)?.value ?? '';
  return [value('month'), Number(value('day'))];
}

export function easter(year: number): Date {
  const century = Math.floor(year / 100);
  const golden = year % 19;
  const moon = (century - Math.floor(century / 4) - Math.floor((8 * century + 13) / 25) + 19 * golden + 15) % 30;
  const full = moon - Math.floor(moon / 28) * (1 - Math.floor(29 / (moon + 1)) * Math.floor((21 - golden) / 11));
  const weekday = (year + Math.floor(year / 4) + full + 2 - century + Math.floor(century / 4)) % 7;
  return new Date(year, 2, 28 + full - weekday);
}

const sinceEaster = (date: Date): number => Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), easter(date.getFullYear()).getMonth(), easter(date.getFullYear()).getDate())) / 86_400_000);
const dayOfYear = (date: Date): number => Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 86_400_000);
const between = (date: Date, month: number, from: number, to = from): boolean => date.getMonth() + 1 === month && date.getDate() >= from && date.getDate() <= to;
const startOf = (date: Date, calendar: string, month: string, days: number, first = 1): boolean => {
  const [m, d] = inCalendar(date, calendar);
  return m === month && d >= first && d < first + days;
};

const later = (date: Date, days: number): Date => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);
const lights: Record<number, Day> = { 2026: ['11', 8], 2027: ['10', 29], 2028: ['10', 17], 2029: ['11', 5], 2030: ['10', 26], 2031: ['11', 14], 2032: ['11', 2], 2033: ['10', 22], 2034: ['11', 10], 2035: ['10', 30] };

const days: Record<string, (date: Date) => boolean> = {
  newyear: (date) => between(date, 12, 31) || between(date, 1, 1),
  christmas: (date) => between(date, 12, 24, 26),
  halloween: (date) => between(date, 10, 30, 31),
  valentine: (date) => between(date, 2, 14),
  april: (date) => between(date, 4, 1),
  nowruz: (date) => startOf(date, 'persian', '1', 2),
  lunar: (date) => startOf(date, 'chinese', '1', 2),
  eid: (date) => startOf(date, 'islamic-umalqura', '10', 2),
  easter: (date) => sinceEaster(date) === 0 || sinceEaster(date) === 1,
  programmer: (date) => dayOfYear(date) === 256,
  suri: (date) => date.getDay() === 2 && startOf(later(date, 1), 'persian', '12', 30) && startOf(later(date, 8), 'persian', '1', 7),
  sizdah: (date) => startOf(date, 'persian', '1', 1, 13),
  yalda: (date) => startOf(date, 'persian', '9', 1, 30) || startOf(date, 'persian', '10', 1),
  leapday: (date) => between(date, 2, 29),
  pi: (date) => between(date, 3, 14),
  patrick: (date) => between(date, 3, 17),
  earth: (date) => between(date, 4, 22),
  moonday: (date) => between(date, 7, 20),
  pirate: (date) => between(date, 9, 19),
  autumn: (date) => startOf(date, 'chinese', '8', 1, 15),
  diwali: (date) => String(date.getMonth() + 1) === lights[date.getFullYear()]?.[0] && date.getDate() === lights[date.getFullYear()]?.[1],
  thanksgiving: (date) => date.getDay() === 4 && between(date, 11, 22, 28),
  hanukkah: (date) => Array.from({ length: 8 }, (_, i) => later(date, -i)).some((day) => startOf(day, 'hebrew', 'Kislev', 1, 25)),
  friday: (date) => date.getDay() === 5 && date.getDate() === 13,
};

export const about: Record<string, [title: string, text: string]> = {
  newyear: ['New Year', 'A new year begins'],
  christmas: ['Christmas', 'Trees, lights and presents'],
  halloween: ['Halloween', 'Pumpkins, costumes and sweets'],
  valentine: ['Valentine’s Day', 'The day of love'],
  april: ['April Fools’ Day', 'A day for harmless jokes'],
  nowruz: ['Nowruz', 'Persian New Year and the first day of spring'],
  lunar: ['Lunar New Year', 'The start of the Chinese year'],
  eid: ['Eid al-Fitr', 'The end of Ramadan'],
  easter: ['Easter', 'Eggs, bunnies and the end of Lent'],
  programmer: ['Programmers’ Day', 'Day 256 of the year, which is 2 to the power of 8'],
  suri: ['Chaharshanbe Suri', 'Jumping over fire before the last Wednesday of the Persian year'],
  sizdah: ['Sizdah Bedar', 'Day 13 of the Persian year, spent outdoors'],
  yalda: ['Yalda Night', 'The longest night of the year, with pomegranates and watermelon'],
  leapday: ['Leap Day', 'The extra day of a leap year'],
  pi: ['Pi Day', 'March 14, or 3.14'],
  patrick: ['St. Patrick’s Day', 'The national day of Ireland'],
  earth: ['Earth Day', 'A day for protecting our planet'],
  moonday: ['Moon Day', 'The first people landed on the Moon on July 20, 1969'],
  pirate: ['Talk Like a Pirate Day', 'Arr! It is what it says'],
  autumn: ['Mid-Autumn Festival', 'Full moon, mooncakes and lanterns'],
  diwali: ['Diwali', 'The festival of lights'],
  thanksgiving: ['Thanksgiving', 'A day to give thanks, in the United States'],
  hanukkah: ['Hanukkah', 'The Jewish festival of lights, for eight days'],
  friday: ['Friday the 13th', 'Said to bring bad luck. The cat disagrees'],
};

export const daysOn = (date: Date): string[] => Object.keys(days).filter((name) => days[name]!(date));
export const occasion = (date: Date, turn = 0): string | undefined => {
  const today = daysOn(date);
  return today[turn % today.length];
};

const small = ['rr.rr', 'rrrrr', '.rrr.', '..r..'];
const egg = (ink: string, dark: string): string[] => ['.ccc.', 'ccccc', 'CcCcC', 'ccccc', '.ccc.'].map((row) => row.replaceAll('c', ink).replaceAll('C', dark));

export const occasions: Record<string, Act> = {
  newyear: {
    time: 10_400,
    props: {
      cone: { at: [5, -6], on: 'top', art: ['..yy..', '..pp..', '.pppp.', '.ypyp.', 'pppppp', 'pypypy'] },
      trail1: { at: [-14, 4], art: ['y', 'Y', 'Y', 'R'] },
      trail2: { at: [6, 4], art: ['y', 'Y', 'Y', 'R'] },
      trail3: { at: [-28, 4], art: ['y', 'Y', 'Y', 'R'] },
      bang1: { at: [-19, -32], art: colored('r'), origin: [-13.5, -26.5] },
      bang2: { at: [1, -38], art: colored('y'), origin: [6.5, -32.5] },
      bang3: { at: [-33, -36], art: colored('b'), origin: [-27.5, -30.5] },
      bang4: { at: [-12, -42], art: colored('p'), origin: [-6.5, -36.5] },
      bang5: { at: [-26, -26], art: colored('g'), origin: [-20.5, -20.5] },
    },
    tracks: () => {
      const bang = (part: string, at: number): Track => glide(part, [at, { sx: .15, sy: .15, o: 0 }], [at + 1, { o: 1 }, rising], [at + 450, { sx: 1.25, sy: 1.25, o: 1 }, linear], [at + 1000, { sx: 1.45, sy: 1.45, y: 3, o: 0 }]);
      const trail = (part: string, at: number, height: number): Track => glide(part, [at, { y: 0, o: 0 }], [at + 1, { o: 1 }, rising], [at + 700, { y: -height, o: 1 }], [at + 701, { o: 0 }]);
      return [
        wearing('cone', 200, 10_100),
        trail('trail1', 1100, 31),
        bang('bang1', 1800),
        trail('trail2', 2300, 37),
        bang('bang2', 3000),
        trail('trail3', 3500, 35),
        bang('bang3', 4200),
        bang('bang4', 6400),
        bang('bang5', 7200),
        hold('eyes', [800, { x: -1 }], [1400, { x: -1, y: -1 }], [2500, { x: 0 }], [3700, { x: -1 }], [5200, { x: 0, y: 0 }], [6400, { y: -1, sy: 1.4 }], [7400, { y: 0, sy: .3 }], [8600, { sy: 1 }], ...blink(9000)),
        hold('left', [1800, { y: -4 }], [2300, { y: 0 }], [4200, { y: -4 }], [4700, { y: 0 }], ...beat(6400, 8400, 160, { y: -4 }, { y: -2 }), [8400, { y: 0 }]),
        hold('right', [3000, { y: -4 }], [3500, { y: 0 }], ...beat(6400, 8400, 160, { y: -2 }, { y: -4 }), [8400, { y: 0 }]),
        glide('hop', ...leap(4400, 5, 320), ...leap(6500, 5, 320), ...leap(6900, 5, 320), ...leap(7300, 5, 320), ...leap(7700, 7, 360)),
        glide('hop', ...squash(8060)),
      ];
    },
  },
  lunar: {
    time: 10_600,
    props: {
      lamp1: { at: [-15, -34], art: ['....d....', '....d....', '....d....', '....d....', '..yyyyy..', '.rrrrrrr.', 'rrRrrrRrr', 'rrRryrRrr', 'rrRrrrRrr', '.rrrrrrr.', '..yyyyy..', '....y....', '....y....', '...y.y...'], origin: [-10.5, -34] },
      lamp2: { at: [12, -34], art: ['....d....', '....d....', '....d....', '....d....', '..yyyyy..', '.rrrrrrr.', 'rrRrrrRrr', 'rrRryrRrr', 'rrRrrrRrr', '.rrrrrrr.', '..yyyyy..', '....y....', '....y....', '...y.y...'], origin: [16.5, -34] },
      string: { at: [-5, 3], art: ['.d.', 'r.r', 'r.r', '.d.', 'r.r', 'r.r', '.d.'], origin: [-3.5, 3] },
      snap: { at: [-9, 1], art: ['y....y.....', '..o....y...', '.....y.....', 'y..y....o..', '......y....', '.o......y..', '...y.o.....', 'y.......y..', '..y..y.....'] },
      coins: { at: [-10, -8], art: ['yy.....yy.....yy.....yy', 'yy.....yy.....yy.....yy', '.......................', '...yy......yy.....yy...', '...yy......yy.....yy...'] },
    },
    tracks: () => [
      ...['lamp1', 'lamp2'].flatMap((part, i) => [glide(part, [300 + i * 250, { y: -16, o: 0 }, falling], [1100 + i * 250, { y: 0, o: 1 }], [9600, { y: 0, o: 1 }, falling], [10_300, { y: -16, o: 0 }]), glide(part, [1100, { r: 0 }, swing], ...[1, 2, 3, 4, 5, 6, 7, 8].map((n): Key => [1100 + n * 950, { r: (n + i) % 2 ? 5 : -5 }, swing]), [9600, { r: 0 }])]),
      shown('string', 1800, 5400),
      glide('string', [1800, { sy: .2 }, springy], [2100, { sy: 1 }], [3000, { sy: 1 }, linear], [5399, { sy: .15 }]),
      hold('snap', ...beat(3000, 5400, 90, { o: 1, sx: 1 }, { o: 0 }, { o: 1, sx: -1 }, { o: .4 }), [5400, { o: 0, sx: 1 }]),
      glide('coins', [5700, { y: -10, o: 0 }], [5701, { o: 1 }, linear], [7000, { y: 14, o: 1 }], [7001, { o: 0 }]),
      hold('left', [1800, { y: -2 }], [3000, { y: -1 }], [5400, { y: 0 }], ...beat(5700, 8100, 200, { y: -4 }, { y: -2 }), [8100, { y: 0 }]),
      hold('right', [3000, { y: -4 }], [5400, { y: 0 }], ...beat(5700, 8100, 200, { y: -2 }, { y: -4 }), [8100, { y: 0 }]),
      hold('top', ...beat(3000, 5400, 60, { x: .5 }, { x: 0 }), [5400, { x: 0 }]),
      hold('eyes', [500, { y: -1 }], [1400, { x: -1, y: 0 }], [3000, { x: 0, sy: .2 }], [4000, { sy: .6 }], [4300, { sy: .2 }], [5400, { sy: 1.4, y: -1 }], [6500, { y: 0, sy: .3 }], [8300, { sy: 1 }]),
      glide('hop', ...leap(3000, 3, 220), ...leap(5700, 5, 320), ...leap(6100, 5, 320), ...leap(6500, 5, 320)),
    ],
  },
  valentine: {
    time: 9800,
    props: {
      love: { at: [-12, -8], art: ['..rrr...rrr..', '.rrrrr.rrrrr.', 'rrwwrrrrrrrrr', 'rrwrrrrrrrrrr', 'rrrrrrrrrrrrr', '.rrrrrrrrrrr.', '..rrrrrrrrr..', '...rrrrrrr...', '....rrrrr....', '.....rrr.....', '......r......'], origin: [-5.5, -2] },
      arrow: { at: [-16, -5], art: ['mm............y..', '.mm...........yy.', '..nnnnnnnnnnnnyyy', '.mm...........yy.', 'mm............y..'] },
      heart1: { at: [-9, -4], art: small },
      heart2: { at: [-6, -5], art: small },
      heart3: { at: [-3, -3], art: small },
      heart4: { at: [2, -5], art: small },
      heart5: { at: [8, -4], art: small },
    },
    tracks: () => [
      glide('love', [300, { sx: .1, sy: .1, o: 0 }], [301, { o: 1 }, springy], [700, { sx: .45, sy: .45 }], [1300, { sx: .45, sy: .45 }, springy], [1600, { sx: .7, sy: .7 }], [2100, { sx: .7, sy: .7 }, springy], [2400, { sx: 1, sy: 1 }], [2800, { sx: 1, sy: 1 }, swing], [2950, { sx: 1.12, sy: 1.12 }, swing], [3150, { sx: 1, sy: 1 }, swing], [3300, { sx: 1.12, sy: 1.12 }, swing], [3500, { sx: 1, sy: 1 }], [5000, { sx: 1, sy: 1, o: 1 }, rising], [5250, { sx: 1.35, sy: 1.35, o: 0 }]),
      glide('arrow', [3900, { x: -44, y: -8, r: 8, o: 0 }], [3901, { o: 1 }, linear], [4300, { x: 0, y: 0, r: 0 }], [5000, { o: 1 }], [5001, { o: 0 }]),
      hold('love', ...beat(4300, 4700, 50, { r: -4 }, { r: 4 }), [4700, { r: 0 }]),
      ...[-7, -3, 1, 4, 7].map((x, i) => glide(`heart${i + 1}`, [5000 + i * 90, { x: 0, y: 2, sx: .5, sy: .5, o: 0 }], [5001 + i * 90, { o: 1 }, rising], [5700 + i * 90, { x: x * .7, y: -6 - (i % 3) * 3, sx: 1.2, sy: 1.2 }, swing], [6600 + i * 90, { x: x * 1.3, y: -13 - (i % 3) * 3 }, swing], [7500 + i * 90, { x, y: -20 - (i % 3) * 3, o: 0 }])),
      hold('eyes', [400, { x: -1, y: -1 }], ...blink(1900), [3900, { sy: 1.4 }], [4700, { sy: 1 }], [5000, { x: 0, sy: 1.5 }], [5600, { y: 0, sy: .3 }], [8200, { sy: 1 }], [8900, { y: 0 }]),
      hold('left', [600, { y: -3 }], [4300, { y: -4 }], [5000, { y: 0 }], [5600, { x: 1, y: 1 }], [8200, { x: 0, y: 0 }]),
      hold('right', [5000, { y: 0 }], [5600, { x: -1, y: 1 }], [8200, { x: 0, y: 0 }]),
      glide('top', [5600, { x: 0 }, swing], [6200, { x: -1 }, swing], [6800, { x: 1 }, swing], [7400, { x: -1 }, swing], [8000, { x: 0 }]),
      glide('hop', ...leap(5000, 5, 320)),
    ],
  },
  nowruz: {
    time: 11_400,
    props: {
      water: { at: [-22, 3], art: ['.bbbbbbbbb.', 'bbbbbbbbbbb', 'bbbbbbbbbbb', 'bbbbbbbbbbb', '.bbbbbbbbb.'], origin: [-16.5, 10] },
      goldfish: { at: [-20, 4], art: ['o..ooo.', '.ooooko', 'o..ooo.'] },
      bowl: { at: [-23, 0], art: ['..sssssssss..', '.s.........s.', 's...........s', 's.w.........s', 's.w.........s', 's...........s', 's...........s', '.s.........s.', '..sssssssss..', '..ddddddddd..'] },
      dish: { at: [-9, 8], art: ['wwwwwww', '.wwwww.'] },
      greens: { at: [-9, 2], art: ['g.g.g.g', 'g.g.g.g', 'ggggggg', 'GgGgGgG', 'GgGgGgG', 'ggggggg'], origin: [-5.5, 8] },
      ribbon: { at: [-10, 5], art: ['.rrrrrrr.', '...r.r...'] },
      bloom1: { at: [-13, -8], art: ['.mmm.', 'mmmmm', 'mmymm', 'mmmmm', '.mmm.'] },
      bloom2: { at: [18, -5], art: ['.ppp.', 'ppppp', 'ppypp', 'ppppp', '.ppp.'] },
    },
    tracks: () => [
      ...['water', 'bowl'].map((part) => glide(part, [200, { y: 6, o: 0 }, springy], [650, { y: 0, o: part === 'water' ? .55 : 1 }], [10_600, { y: 0, o: part === 'water' ? .55 : 1 }, falling], [11_000, { y: 6, o: 0 }])),
      glide('goldfish', [700, { x: 0, y: 1, o: 0 }], [900, { o: 1 }, swing], [1900, { x: 1, y: 0 }], [2300, { x: 1, y: 0 }, swing], [3300, { x: -2, y: 1 }, swing], [4300, { x: 1, y: 1 }], [5600, { x: 1, y: 1, r: 0 }, rising], [6050, { x: 0, y: -11, r: -20 }, falling], [6500, { x: -1, y: 1, r: 0 }, swing], [7500, { x: 1, y: 0 }, swing], [8700, { x: -2, y: 1 }, swing], [10_400, { x: 1, y: 0, o: 1 }], [10_600, { o: 0 }]),
      hold('goldfish', [2100, { sx: -1 }], [3300, { sx: 1 }], [7600, { sx: -1 }], [8700, { sx: 1 }]),
      glide('dish', [1300, { y: 2, o: 0 }, springy], [1600, { y: 0, o: 1 }], [10_600, { o: 1 }], [11_000, { o: 0 }]),
      glide('greens', [1800, { sy: .05, o: 0 }], [1801, { o: 1 }, swing], [2700, { sy: .4 }, swing], [3600, { sy: .7 }, springy], [4600, { sy: 1 }], [10_200, { sy: 1, o: 1 }, falling], [10_700, { sy: .1, o: 0 }]),
      glide('ribbon', [4800, { sx: .1, o: 0 }], [4801, { o: 1 }, springy], [5200, { sx: 1 }], [10_200, { o: 1 }], [10_400, { o: 0 }]),
      ...['bloom1', 'bloom2'].map((part, i) => glide(part, [7000 + i * 300, { sx: .1, sy: .1, r: -60, o: 0 }], [7001 + i * 300, { o: 1 }, springy], [7600 + i * 300, { sx: 1, sy: 1, r: 0 }, swing], [9400, { r: 40, o: 1 }, falling], [10_000, { sx: .1, sy: .1, r: 90, o: 0 }])),
      hold('eyes', [500, { x: -1 }], [1900, { y: 1 }], ...blink(3000), [5600, { y: -1, sy: 1.4 }], [6500, { y: 0, sy: 1 }], [7000, { x: 0, sy: .3 }], [9200, { sy: 1 }], ...blink(9700)),
      hold('left', [4700, { y: 1 }], [5200, { y: 0 }], [5700, { y: -4 }], [6500, { y: 0 }], ...beat(7000, 9000, 250, { y: -4 }, { y: -2 }), [9000, { y: 0 }]),
      hold('right', ...beat(7000, 9000, 250, { y: -2 }, { y: -4 }), [9000, { y: 0 }]),
      hold('top', ...beat(7000, 9000, 250, { x: -1 }, { x: 1 }), [9000, { x: 0 }]),
      glide('hop', ...leap(6550, 4, 300)),
    ],
  },
  eid: {
    time: 10_800,
    props: {
      moon: { at: [-30, -40], art: ['....yyyy..', '..yyyy....', '.yyyy.....', '.yyy......', 'yyyy......', 'yyyy......', '.yyy......', '.yyyy.....', '..yyyy....', '....yyyy..'] },
      star1: { at: [-20, -34], art: star },
      star2: { at: [-10, -42], art: star },
      star3: { at: [6, -36], art: star },
      star4: { at: [-40, -30], art: star },
      lantern: { at: [-7, 1], art: ['...d...', '..YYY..', '.YYYYY.', '.YyyyY.', '.YywyY.', '.YyyyY.', '.YYYYY.', '..YYY..'], origin: [-3.5, 1] },
      glow: { at: [-10, 0], art: ['....yyyyy....', '..yyyyyyyyy..', '.yyyyyyyyyyy.', 'yyyyyyyyyyyyy', 'yyyyyyyyyyyyy', 'yyyyyyyyyyyyy', '.yyyyyyyyyyy.', '..yyyyyyyyy..', '....yyyyy....'], behind: true, origin: [-3.5, 4.5] },
    },
    tracks: () => [
      glide('moon', [300, { x: -6, y: 14, o: 0 }, rising], [2600, { x: 0, y: 0, o: 1 }], [9600, { x: 0, y: 0, o: 1 }, falling], [10_400, { x: 3, y: -4, o: 0 }]),
      ...[1, 2, 3, 4].map((n) => hold(`star${n}`, ...beat(2200 + n * 450, 9000 + n * 250, 330, { o: 1, sx: 1, sy: 1 }, { o: .45, sx: .7, sy: .7 }, { o: 1 }, { o: .8 }), [9000 + n * 250, { o: 0, sx: 1, sy: 1 }])),
      glide('lantern', [1000, { y: 5, o: 0 }, springy], [1500, { y: 0, o: 1 }], [9600, { y: 0, o: 1 }, falling], [10_100, { y: 5, o: 0 }]),
      glide('lantern', [3000, { r: 0 }, swing], [3600, { r: 14 }, swing], [4400, { r: -14 }, swing], [5200, { r: 14 }, swing], [6000, { r: -14 }, swing], [6800, { r: 10 }, swing], [7600, { r: 0 }]),
      glide('glow', [1700, { sx: .4, sy: .4, o: 0 }, swing], [2400, { sx: 1, sy: 1, o: .22 }, swing], [3400, { sx: 1.15, sy: 1.15, o: .3 }, swing], [4400, { sx: 1, sy: 1, o: .2 }, swing], [5400, { sx: 1.15, sy: 1.15, o: .3 }, swing], [6400, { sx: 1, sy: 1, o: .2 }, swing], [8400, { sx: 1.15, sy: 1.15, o: .3 }, swing], [9500, { sx: .4, sy: .4, o: 0 }]),
      hold('left', [1200, { y: -3 }], [10_000, { y: 0 }]),
      hold('right', [7700, { y: -4 }], [7900, { y: -2 }], [8100, { y: -4 }], [8300, { y: -2 }], [8500, { y: -4 }], [8800, { y: 0 }]),
      hold('eyes', [400, { x: -1, y: -1 }], [1200, { y: 0 }], [2600, { y: -1 }], ...blink(3400), [5000, { x: 0 }], [6000, { sy: .4 }], [7600, { y: 0, sy: 1 }], [8600, { sy: .3 }], [9200, { sy: 1 }]),
      glide('top', [3000, { x: 0 }, swing], [3600, { x: -.8 }, swing], [4400, { x: .8 }, swing], [5200, { x: -.8 }, swing], [6000, { x: .8 }, swing], [6800, { x: 0 }]),
    ],
  },
  easter: {
    time: 11_000,
    props: {
      ears: { at: [4, -7], on: 'top', art: ['.ww..ww.', '.wm..mw.', '.wm..mw.', '.wm..mw.', '.wm..mw.', '.ww..ww.', '.ww..ww.'] },
      egg1: { at: [-29, 5], art: egg('b', 'w') },
      egg2: { at: [-21, 5], art: egg('y', 'r') },
      egg3: { at: [-13, 5], art: egg('p', 'g') },
      chick: { at: [-21, 3], art: ['.yyy.', 'yykyo', 'yyyyo', '.yyy.', '.o.o.'], origin: [-18.5, 8] },
      shell: { at: [-21, 7], art: ['y.y.y', 'yyyyy', '.yyy.'] },
      shards: { at: [-25, 0], art: ['y.....y.....y', '.............', '...r.....r...', '.............', 'y...........y'] },
    },
    tracks: () => [
      wearing('ears', 200, 10_700),
      ...[1, 2, 3].map((n) => glide(`egg${n}`, [900 + n * 250, { y: -9, o: 0 }, falling], [1200 + n * 250, { y: 0, o: 1 }, rising], [1310 + n * 250, { y: -2 }, falling], [1420 + n * 250, { y: 0 }], ...(n === 2 ? [[5000, { o: 1 }], [5001, { o: 0 }]] satisfies Key[] : [[9800, { y: 0, o: 1 }, falling], [10_300, { y: 5, o: 0 }]] satisfies Key[]))),
      hold('egg2', ...beat(3000, 3500, 90, { r: -7 }, { r: 7 }), [3500, { r: 0 }], ...beat(4100, 5000, 70, { r: -11 }, { r: 11 }), [5000, { r: 0 }]),
      glide('shell', [5000, { o: 0 }], [5001, { o: 1 }], [9800, { y: 0, o: 1 }, falling], [10_300, { y: 4, o: 0 }]),
      glide('shards', [5000, { sx: .4, sy: .4, o: 0 }], [5001, { o: 1 }, rising], [5400, { sx: 1.2, sy: 1.2, y: 1, o: 0 }]),
      glide('chick', [5000, { y: 3, o: 0 }], [5001, { o: 1 }, rising], [5250, { y: -5 }, falling], [5500, { y: 0 }], [6400, { x: 0, y: 0 }, rising], [6600, { x: 4, y: -7 }, falling], [6800, { x: 8, y: -3 }, rising], [7000, { x: 10.5, y: -6 }, falling], [7200, { x: 14, y: 2 }], [9600, { x: 14, y: 2, o: 1 }, falling], [10_100, { x: 14, y: 7, o: 0 }]),
      hold('eyes', [900, { x: -1 }], [3000, { y: 1 }], [4100, { sy: 1.4 }], [5000, { y: 0, sy: 1.6 }], [5800, { sy: 1 }], [7200, { y: 1 }], [7600, { sy: .3 }], [9200, { sy: 1 }], [10_000, { x: 0, y: 0 }]),
      hold('left', [5000, { y: -4 }], [5600, { y: 0 }], ...beat(7500, 9000, 200, { y: -3 }, { y: -1 }), [9000, { y: 0 }]),
      hold('right', [5000, { y: -4 }], [5600, { y: 0 }], ...beat(7500, 9000, 200, { y: -1 }, { y: -3 }), [9000, { y: 0 }]),
      glide('hop', ...leap(1450, 3, 250), ...leap(1700, 3, 250), ...leap(1950, 3, 250), ...leap(5000, 6, 340), ...leap(7500, 4, 300), ...leap(7900, 4, 300), ...leap(8300, 4, 300)),
    ],
  },
  april: {
    time: 9600,
    props: {
      peel: { at: [-25, 6], art: ['...yy....', '..yYy....', '.yy.yyy..', 'yy...Y.yy'] },
      dizzy: { at: [-22, -10], art: ['.y....y.....y.', 'yyy..........y'], origin: [-15, -9] },
      thud: { at: [-34, 8], art: ['s..s...................s..s', '.s.......................s.'] },
      flower: { at: [2, 5], on: 'top', art: ['ppp', 'pyp', 'ppp'] },
      squirt: { at: [-9, 4], art: ['b..bb.bb.b.', '...........', '..b..b.....'], origin: [2, 5.5] },
    },
    tracks: () => [
      glide('peel', [200, { y: -10, o: 0 }, falling], [600, { y: 0, o: 1 }], [2780, { x: 0, y: 0, r: 0 }, rising], [3100, { x: -9, y: -13, r: 200 }, falling], [3500, { x: -16, y: 0, r: 360, o: 1 }], [7000, { o: 1 }], [7300, { o: 0 }]),
      glide('all', [1000, { x: 0, r: 0 }, linear], [2750, { x: -22, r: 0 }, rising], [3050, { x: -26, r: 60, y: -9 }, falling], [3350, { x: -28, r: 90, y: -8 }], [4700, { x: -28, r: 90, y: -8 }, rising], [5000, { x: -26, r: 0, y: -4 }, falling], [5150, { x: -26, y: 0 }], [5900, { x: -26 }, linear], [7700, { x: 0 }]),
      hold('odd', ...beat(1000, 2750, 110, { y: -1 }, { y: 0 }), [2750, { y: 0 }], ...beat(3400, 4400, 160, { y: -1 }, { y: 0 }), [4400, { y: 0 }], ...beat(5900, 7650, 110, { y: -1 }, { y: 0 }), [7650, { y: 0 }]),
      hold('even', ...beat(1000, 2750, 110, { y: 0 }, { y: -1 }), [2750, { y: 0 }], ...beat(3400, 4400, 160, { y: 0 }, { y: -1 }), [4400, { y: 0 }], ...beat(5900, 7650, 110, { y: 0 }, { y: -1 }), [7650, { y: 0 }]),
      shown('thud', 3350, 3550),
      hold('dizzy', ...beat(3500, 4700, 130, { o: 1, sx: 1 }, { o: 1, sx: .5 }, { o: 1, sx: -.5 }, { o: 1, sx: -1 }), [4700, { o: 0, sx: 1 }]),
      hold('eyes', [600, { x: 1, y: -1 }], [2750, { x: 0, y: 0, sy: 1.7 }], [3350, { sy: .15 }], [4700, { sy: 1 }], ...blink(5300), [5500, { x: -1 }], [5900, { x: 1 }], [7800, { x: -1 }], [8300, { sy: .3 }], [9200, { x: 0, sy: 1 }]),
      hold('left', [2750, { y: -4 }], [3350, { y: 0 }]),
      hold('right', [2750, { y: -4 }], [3350, { y: 0 }]),
      shown('flower', 7800, 9400),
      hold('squirt', [8300, { o: 1, sx: .3 }], [8380, { sx: .6 }], [8460, { sx: 1 }], [8600, { sx: .8 }], [8700, { sx: 1 }], [8850, { sx: .8 }], [8950, { o: 0, sx: 1 }]),
      hold('top', ...beat(8300, 8900, 80, { y: .5 }, { y: 0 }), [8900, { y: 0 }]),
    ],
  },
  programmer: {
    time: 11_000,
    props: {
      screen: { at: [-32, -12], art: ['DDDDDDDDDDDDDDDDDDDDDDDDD', 'DrDyDgDDDDDDDDDDDDDDDDDDD', ...Array<string>(13).fill('kkkkkkkkkkkkkkkkkkkkkkkkk'), 'DDDDDDDDDDDDDDDDDDDDDDDDD'], origin: [-19.5, 4] },
      code1: { at: [-30, -9], art: ['ppp.bbbbbb.y'], origin: [-30, -8.5] },
      code2: { at: [-28, -7], art: ['bbbb.g.oooooo'], origin: [-28, -6.5] },
      code3: { at: [-28, -5], art: ['pp.bbbbb.g.yyyy'], origin: [-28, -4.5] },
      code4: { at: [-26, -3], art: ['bbbbbbb.oooo'], origin: [-26, -2.5] },
      code5: { at: [-28, -1], art: ['pppppp.bbb'], origin: [-28, -.5] },
      done: { at: [-30, 1], art: ['ggggggggggggggggggggg'], origin: [-30, 1.5] },
      number: { at: [-5, -15], art: ['yyy.yyy.yyy', '..y.y...y..', 'yyy.yyy.yyy', 'y.....y.y.y', 'yyy.yyy.yyy'] },
      shades: { at: [2, 2], on: 'top', art: ['kkkkkkkkkkkk', '.kwkk..kwkk.', '.kkkk..kkkk.'] },
    },
    tracks: () => [
      glide('screen', [200, { sx: .1, sy: .1, o: 0 }, springy], [700, { sx: 1, sy: 1, o: 1 }], [10_200, { sx: 1, sy: 1, o: 1 }, falling], [10_600, { sx: .1, sy: .1, o: 0 }]),
      ...[1, 2, 3, 4, 5].map((n) => hold(`code${n}`, ...[1, 2, 3, 4, 5, 6].map((part): Key => [500 + n * 650 + part * 90, { o: 1, sx: part / 6 }]), [10_200, { o: 0, sx: 1 }])),
      hold('done', ...Array.from({ length: 14 }, (_, i): Key => [4900 + i * 80, { o: 1, sx: (i + 1) / 14 }]), [10_200, { o: 0, sx: 1 }]),
      hold('left', ...beat(1200, 4700, 90, { y: 1.5 }, { y: .5 }), [4700, { y: 0 }], [6200, { y: -4 }], [6900, { y: 0 }]),
      hold('right', ...beat(1200, 4700, 130, { y: .5 }, { y: 1.5 }), [4700, { y: 0 }], [6200, { y: -4 }], [6900, { y: 0 }], [8300, { x: -1, y: 1 }], [10_100, { x: 0, y: 0 }]),
      hold('eyes', [700, { x: -1 }], [2000, { sy: .7 }], [4900, { sy: 1 }], [6100, { sy: 1.4 }], [6900, { x: 0, sy: 1 }], ...blink(7100), [10_500, { sy: .3 }], [10_700, { sy: 1 }]),
      glide('number', [6200, { sx: .2, sy: .2, o: 0 }], [6201, { o: 1 }, springy], [6600, { sx: 1, sy: 1 }], [9800, { y: 0, o: 1 }, falling], [10_200, { y: -3, o: 0 }]),
      glide('shades', [7200, { y: -22, o: 0 }], [7400, { o: 1 }, linear], [8200, { y: 0 }], [10_200, { y: 0, o: 1 }, rising], [10_500, { y: -6, o: 0 }]),
      glide('hop', ...leap(6200, 6, 360)),
      glide('hop', ...squash(8200, .15)),
    ],
  },
  halloween: {
    time: 11_000,
    props: {
      witch: { at: [1, -8], on: 'top', art: ['........PP....', '.......PPPP...', '......PPP.....', '.....PPPP.....', '....PPPPPP....', '....oooooo....', '..PPPPPPPPPP..', 'PPPPPPPPPPPPPP'] },
      pumpkin: { at: [-18, 1], art: ['.....GG....', '..ooogooo..', '.oYooYooYo.', 'ooYooYooYoo', 'ooYooYooYoo', 'ooYooYooYoo', 'ooYooYooYoo', '.oYooYooYo.', '..ooooooo..'], origin: [-12.5, 10] },
      face: { at: [-18, 1], art: ['...........', '...........', '..yy...yy..', '..yyy.yyy..', '...........', '.y.y.y.y.y.', '.yyyyyyyyy.', '...y.y.y...'], origin: [-12.5, 10] },
      bat1: { at: [-6, -20], art: ['PP.....PP', 'PPP.P.PPP', '.PPPPPPP.', '..PPPPP..', '...P.P...'] },
      bat2: { at: [-2, -28], art: ['PP.....PP', 'PPP.P.PPP', '.PPPPPPP.', '..PPPPP..', '...P.P...'] },
      bat3: { at: [2, -16], art: ['PP.....PP', 'PPP.P.PPP', '.PPPPPPP.', '..PPPPP..', '...P.P...'] },
      start: { at: [17, -5], art: ['yy', 'yy', 'yy', '..', 'yy'] },
    },
    tracks: () => [
      wearing('witch', 200, 10_700),
      glide('pumpkin', [900, { y: 0, sx: .2, sy: .1, o: 0 }], [901, { o: 1 }, springy], [1400, { sx: 1, sy: 1 }], [10_100, { sx: 1, sy: 1, o: 1 }, falling], [10_500, { sx: .2, sy: .1, o: 0 }]),
      hold('face', [2300, { o: .6 }], [2380, { o: 0 }], [2520, { o: 1 }], [2600, { o: .3 }], [2700, { o: 1 }], ...beat(2900, 9900, 170, { o: 1 }, { o: .8 }, { o: .95 }, { o: .7 }), [9900, { o: 0 }]),
      ...['pumpkin', 'face'].map((part) => hold(part, ...beat(3600, 5200, 130, { y: -1, r: -3 }, { y: 0, r: 0 }, { y: -1, r: 3 }, { y: 0, r: 0 }), [5200, { y: 0, r: 0 }])),
      ...[0, 1, 2].flatMap((i) => [
        glide(`bat${i + 1}`, [5200 + i * 350, { x: 24, y: 6, o: 0 }], [5400 + i * 350, { o: 1 }, linear], ...along(5400 + i * 350, 8600 + i * 350, (p) => ({ x: 24 - 96 * p, y: 6 - 14 * p + Math.sin(p * 11 + i) * 4 })), [9000 + i * 350, { x: -82, o: 0 }]),
        hold(`bat${i + 1}`, ...beat(5200 + i * 350, 9000 + i * 350, 90, { sy: 1 }, { sy: .75 }), [9000 + i * 350, { sy: 1 }]),
      ]),
      hold('eyes', [900, { x: -1 }], [2520, { sy: 1.7 }], [3300, { sy: 1 }], [3900, { sy: .3 }], [5200, { x: 1, y: -1, sy: 1 }], [6400, { x: 0 }], [7200, { x: -1 }], [9000, { y: 0 }], [10_200, { x: 0 }]),
      shown('start', 2520, 3200),
      glide('hop', ...leap(2520, 6, 340)),
      glide('hop', ...squash(2860)),
      hold('left', [2520, { y: -4 }], [3000, { y: 0 }], ...beat(3900, 5100, 200, { y: -3 }, { y: -1 }), [5100, { y: 0 }], [7400, { y: -4 }], [7600, { y: -2 }], [7800, { y: -4 }], [8000, { y: -2 }], [8200, { y: 0 }]),
      hold('right', [2520, { y: -4 }], [3000, { y: 0 }], ...beat(3900, 5100, 200, { y: -1 }, { y: -3 }), [5100, { y: 0 }]),
    ],
  },
  christmas: {
    time: 11_600,
    props: {
      santa: { at: [3, -5], on: 'top', art: ['....rrr....', '...rrrrr...', '..rrrrrrrww', '..rrrrrr.ww', '.wwwwwwww..'] },
      tree: { at: [-27, -5], art: ['......g......', '.....ggg.....', '....ggggg....', '...gGggGgg...', '.....ggg.....', '....ggggg....', '...ggggggg...', '..gGgggggGg..', '....ggggg....', '...ggggggg...', '..ggggggggg..', '.gGggggggGgg.', 'GgGgGgGgGgGgG', '.....nnn.....', '.....nnn.....'], origin: [-20.5, 10] },
      lights1: { at: [-27, -5], art: ['.............', '.............', '.....r.......', '........y....', '.............', '.............', '....y...b....', '.............', '.............', '.....b.......', '...r.....r...', '.............', '......y......'] },
      lights2: { at: [-27, -5], art: ['.............', '.............', '.......b.....', '....y........', '.............', '......r......', '.............', '...b.....y...', '.............', '........r....', '......y......', '..b.......y..', '.............'] },
      tip: { at: [-23, -8], art: star },
      box: { at: [-10, 6], art: ['bbbybbb', 'bbbybbb', 'bbbybbb', 'bbbybbb'] },
      lid: { at: [-11, 3], art: ['..yy.yy..', '...yyy...', 'BBBByBBBB'], origin: [-6.5, 6] },
      mini: { at: [-9, 2], art: ['.rr..', '.www.', 'aaaaa', 'akaka', 'aaaaa'], origin: [-6.5, 7], behind: true },
      sparks: { at: [-14, -4], art: ['y.....r.....b..', '...............', '..g.........p..', '...............', 'r.............y'] },
    },
    tracks: () => [
      wearing('santa', 200, 11_300),
      glide('tree', [800, { sx: .2, sy: .05, o: 0 }], [801, { o: 1 }, springy], [1400, { sx: 1, sy: 1 }], [10_700, { sx: 1, sy: 1, o: 1 }, falling], [11_100, { sx: .2, sy: .05, o: 0 }]),
      glide('tip', [1900, { x: 14, y: 8, r: 0, o: 0 }], [1901, { o: 1 }, rising], [2300, { x: 7, y: -4, r: 180 }, falling], [2650, { x: 0, y: 0, r: 360 }], [10_600, { o: 1 }], [10_700, { o: 0 }]),
      hold('lights1', ...beat(3000, 10_600, 380, { o: 1 }, { o: .25 }), [10_600, { o: 0 }]),
      hold('lights2', ...beat(3000, 10_600, 380, { o: .25 }, { o: 1 }), [10_600, { o: 0 }]),
      glide('box', [4300, { y: -16, o: 0 }], [4301, { o: 1 }, falling], [4700, { y: 0, sy: 1 }, rising], [4780, { sy: .7 }, swing], [4950, { sy: 1 }], [10_500, { y: 0, o: 1 }, falling], [10_900, { y: 5, o: 0 }]),
      glide('lid', [4300, { y: -16, o: 0 }], [4301, { o: 1 }, falling], [4700, { y: 0 }, rising], [4780, { y: 1 }, swing], [4950, { y: 0 }], ...beat(5600, 6500, 90, { r: -5 }, { r: 5 }), [6500, { x: 0, y: 0, r: 0 }, rising], [6900, { x: -4, y: -14, r: -120 }, falling], [7350, { x: -7, y: 2, r: -180, o: 1 }], [7700, { o: 0 }]),
      glide('sparks', [6500, { sx: .3, sy: .3, y: 4, o: 0 }], [6501, { o: 1 }, rising], [7000, { sx: 1.2, sy: 1.2, y: 0, o: 1 }, linear], [7500, { y: 3, o: 0 }]),
      glide('mini', [6500, { y: 5, o: 0 }], [6501, { o: 1 }, springy], [6900, { y: 0 }], ...leap(7600, 2, 260), ...leap(8000, 2, 260), ...leap(8400, 2, 260), [9900, { y: 0, o: 1 }, falling], [10_300, { y: 5, o: 0 }]),
      hold('eyes', [800, { x: -1 }], [1900, { y: -1 }], [3000, { y: 0, sy: 1.4 }], [3600, { sy: .4 }], [4300, { y: -1, sy: 1 }], [4750, { y: 1 }], [5600, { sy: 1.3 }], [6500, { y: 0, sy: 1.6 }], [7300, { sy: 1 }], [7600, { sy: .3 }], [9000, { sy: 1 }], ...blink(9500), [10_600, { x: 0 }]),
      hold('left', [1800, { y: -4 }], [2300, { y: 0 }], [5600, { y: 1 }], [6500, { y: -4 }], [7000, { y: 0 }], ...beat(7600, 8900, 200, { y: -4 }, { y: -2 }), [8900, { y: 0 }], [9900, { y: -4 }], [10_100, { y: -2 }], [10_300, { y: 0 }]),
      hold('right', [6500, { y: -4 }], [7000, { y: 0 }], ...beat(7600, 8900, 200, { y: -2 }, { y: -4 }), [8900, { y: 0 }]),
      glide('hop', ...leap(3000, 4, 300), ...leap(6500, 5, 320), ...leap(7600, 3, 260), ...leap(8000, 3, 260), ...leap(8400, 3, 260)),
    ],
  },
  ...holidays,
};
