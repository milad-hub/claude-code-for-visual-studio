import { along, beat, blink, burn, colored, drop, falling, fires, flame, float, glide, grow, heart, hold, leap, linear, rising, shown, springy, squash, star, steps, swing, wearing, type Act, type Track } from './motion.ts';

const digits: Record<string, string[]> = { '3': ['yyy', '..y', 'yyy', '..y', 'yyy'], '.': ['.', '.', '.', '.', 'y'], '1': ['.y.', 'yy.', '.y.', '.y.', 'yyy'], '4': ['y.y', 'y.y', 'yyy', '..y', '..y'], '5': ['yyy', 'y..', 'yyy', '..y', 'yyy'], '9': ['yyy', 'y.y', 'yyy', '..y', 'yyy'] };
const pi: [digit: string, x: number][] = [['3', -31], ['.', -27], ['1', -25], ['4', -21], ['1', -17], ['5', -13], ['9', -9]];
const lamps = [-8, -17, -26, -35];
const branches = [-24, -22, -20, -18, -14, -12, -10, -8];

const burst = (part: string, at: number): Track => glide(part, [at, { sx: .1, sy: .1, o: 0 }], [at + 1, { o: 1 }, rising], [at + 500, { sx: 1.1, sy: 1.1, o: 1 }, linear], [at + 1100, { sx: 1.3, sy: 1.3, y: 2, o: 0 }]);
const round = (size: number, ink: (x: number, y: number) => string): string[] => Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => (Math.hypot(x - (size - 1) / 2, y - (size - 1) / 2) <= size / 2 - .1 ? ink(x, y) : '.')).join(''));

const land = ['......ggg.............', '..ggggggg......ggg....', '.gggggggg....gggggg...', '..gggggg....ggggggggg.', '...gggg.....gggggggg..', '....gg.......ggggggg..', '.....ggg.....gggg..g..', '.....gggg.....ggg.....', '.....ggg......gg...gg.', '......g............gg.', '....ggggggg...gggggg..'];
const globe = (turn: number): string[] => round(11, (x, y) => (land[y]![(x + turn) % 22] === 'g' ? 'g' : 'b'));
const turns = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const rainbow = Array.from({ length: 14 }, (_, y) => Array.from({ length: 28 }, (_, x) => 'roygbp'[Math.floor(14 - Math.hypot(x - 13.5, y - 13.5))] ?? '.').join(''));
const line = Array.from({ length: 15 }, (_, y) => Array.from({ length: 20 }, (_, x) => (x === Math.round(y * 19 / 14) ? 's' : '.')).join(''));
const scattered: [x: number, y: number, ink: string][] = [[1, 1, 'o'], [8, 5, 'r'], [14, 0, 'y'], [20, 7, 'n'], [26, 3, 'o'], [32, 8, 'r'], [37, 1, 'y']];
const leaves = Array.from({ length: 10 }, (_, y) => Array.from({ length: 40 }, (_, x) => scattered.find(([left, top]) => y - top >= 0 && y - top < 2 && x - left >= y - top && x - left < 2 + y - top)?.[2] ?? '.').join(''));

function spin(turn: number): [number, { o: number }][] {
  return beat(1500, 9800, 90, {}).flatMap(([at], i): [number, { o: number }][] => {
    if (i % 11 === turn) return [[at, { o: 1 }]];
    return i % 11 === (turn + 1) % 11 ? [[at, { o: 0 }]] : [];
  });
}

export const holidays: Record<string, Act> = {
  yalda: {
    time: 11_400,
    props: {
      star1: { at: [-30, -16], art: star, origin: [-27.5, -14] },
      star2: { at: [-14, -20], art: star, origin: [-11.5, -18] },
      star3: { at: [4, -17], art: star, origin: [6.5, -15] },
      candle: { at: [-33, 4], art: ['.k.', 'www', 'www', 'www', 'www', 'yyy'] },
      flame: { at: [-33, 0], art: flame },
      fruit: { at: [-27, 3], art: ['..R.R..', '..RRR..', '.rrrrr.', 'rwrrrrr', 'rrrrrrr', 'rrrrrrr', '.rrrrr.'] },
      melon: { at: [-15, 1], art: ['...ggggg...', '.gGgGgGgGg.', 'ggGgGgGgGgg', 'gGgGgGgGgGg', 'gGgGgGgGgGg', 'gGgGgGgGgGg', 'ggGgGgGgGgg', '.gGgGgGgGg.', '...ggggg...'] },
      half: { at: [-17, 4], art: ['grrrrrrrrrrrg', 'gwrkrrkrrkrwg', '.gwrrkrrkrwg.', '..gwrrrrrwg..', '...ggwwwgg...', '.....ggg.....'] },
      seeds: { at: [-4, 2], art: ['D..D', '.D..'] },
    },
    tracks: () => [
      ...[1, 2, 3].map((n) => hold(`star${n}`, ...beat(300 + n * 300, 10_600, 340, { o: 1, sx: 1, sy: 1 }, { o: .5, sx: .7, sy: .7 }), [10_600, { o: 0 }])),
      drop('candle', 700, 10_500),
      burn('flame', 1500, 10_500),
      drop('fruit', 1500, 10_500),
      glide('melon', [2300, { y: -16, o: 0 }], [2301, { o: 1 }, falling], [2700, { y: 0 }, rising], [2800, { y: -2 }, falling], [2900, { y: 0, o: 1 }], [4000, { o: 1 }], [4001, { o: 0 }]),
      glide('half', [4000, { sx: .7, sy: 1.3, o: 0 }], [4001, { o: 1 }, springy], [4400, { sx: 1, sy: 1 }], [10_500, { o: 1, y: 0 }, falling], [10_900, { o: 0, y: 4 }]),
      glide('seeds', ...[6300, 7700].flatMap((at) => [[at, { x: 0, y: 0, o: 0 }], [at + 1, { o: 1 }, linear], [at + 200, { x: -3, y: -3 }, linear], [at + 600, { x: -8, y: 5, o: 1 }], [at + 700, { o: 0 }]] as [number, { x?: number; y?: number; o?: number }, string?][])),
      hold('eyes', [700, { x: -1 }], [2300, { y: -1 }], [2700, { y: 1 }], [3400, { y: 0, sy: 1.4 }], [4000, { sy: .3 }], [4700, { y: 1, sy: 1 }], [5200, { sy: .3 }], [6200, { y: 0, sy: 1 }], [6600, { y: 1, sy: .3 }], [7600, { y: 0, sy: 1 }], [8000, { sy: .3 }], [9300, { y: -1, sy: 1 }], [10_500, { x: 0, y: 0 }]),
      hold('left', [3400, { y: -4 }], [4000, { y: 2 }], [4400, { y: 0 }], ...beat(4900, 6100, 150, { y: -2 }, { y: 0 }), [6100, { y: 0 }], ...beat(6900, 7500, 150, { y: -2 }, { y: 0 }), [7500, { y: 0 }]),
      hold('top', ...beat(5200, 6200, 130, { y: .6 }, { y: 0 }), [6200, { y: 0 }], ...beat(6900, 7600, 130, { y: .6 }, { y: 0 }), [7600, { y: 0 }]),
      glide('hop', ...leap(3700, 4, 300), ...leap(8200, 3, 260), ...leap(8600, 3, 260)),
    ],
  },
  suri: {
    time: 10_800,
    props: {
      logs: { at: [-13, 8], art: ['.nn....nn.', 'nnnnnnnnnn'] },
      fire1: { at: [-12, 0], art: fires[0]! },
      fire2: { at: [-12, 0], art: fires[1]! },
      sparks: { at: [-14, -6], art: ['..y.....o...', '.....o......', 'o.........y.', '...y....r...'] },
    },
    tracks: () => [
      drop('logs', 300, 9800),
      hold('fire1', ...beat(1200, 9700, 280, { o: 1 }, { o: 0 }), [9700, { o: 0 }]),
      hold('fire2', ...beat(1480, 9700, 280, { o: 1 }, { o: 0 }), [9700, { o: 0 }]),
      glide('sparks', ...beat(1500, 9000, 750, { y: 0, o: 0 }, { y: 4, o: 1 }).flatMap(([at]) => [[at, { y: 5, o: 0 }], [at + 100, { o: 1 }, linear], [at + 700, { y: -6, o: 0 }]] as [number, { y?: number; o?: number }, string?][])),
      glide('all', [2400, { x: 0, y: 0 }, swing], [2800, { x: 3 }, swing], [2900, { x: 3, y: 0 }], ...along(2900, 3900, (p) => ({ x: 3 - 35 * p, y: -64 * p * (1 - p) })), [5400, { x: -32, y: 0 }], ...along(5400, 6400, (p) => ({ x: -32 + 32 * p, y: -64 * p * (1 - p) })), [6401, { x: 0, y: 0 }]),
      ...steps(2400, 2840),
      hold('eyes', [1200, { x: -1, sy: 1.4 }], [2400, { sy: 1 }], [2900, { y: 1, sy: 1.6 }], [3900, { x: 0, y: 0, sy: .3 }], [4700, { x: 1, sy: 1 }], [5400, { y: 1, sy: 1.6 }], [6400, { x: -1, y: 0, sy: .3 }], [8900, { sy: 1 }], [10_000, { x: 0 }]),
      hold('left', [2900, { y: -4 }], [3900, { y: 0 }], [5400, { y: -4 }], [6400, { y: 0 }], ...beat(6900, 8900, 200, { y: -4 }, { y: -1 }), [8900, { y: 0 }]),
      hold('right', [2900, { y: -4 }], [3900, { y: 0 }], [5400, { y: -4 }], [6400, { y: 0 }], ...beat(6900, 8900, 200, { y: -1 }, { y: -4 }), [8900, { y: 0 }]),
      glide('hop', ...squash(3900, .25), ...squash(6400, .25)),
      glide('hop', ...leap(7000, 4, 300), ...leap(7500, 4, 300), ...leap(8000, 4, 300)),
    ],
  },
  sizdah: {
    time: 11_600,
    props: {
      basket: { at: [-16, 4], art: ['...nnnnn...', '..n.....n..', '..n.....n..', 'YYYYYYYYYYY', 'nYnYnYnYnYn', '.nYnYnYnYn.'] },
      line: { at: [-19, -11], art: line, origin: [0, 3] },
      kite: { at: [-24, -20], art: ['....r....', '...rry...', '..rrryy..', '.rrrryyy.', 'bbbbbgggg', '.bbbbggg.', '..bbbgg..', '...bbg...', '....b....'], origin: [0, 3] },
      tail: { at: [-27, -14], art: ['......m', '....mm.', '...m...', '...m...', '.mm....', 'm......'], origin: [0, 3] },
      grass1: { at: [-33, 7], art: ['.y....', 'g.g..m', 'gGg.gG'] },
      grass2: { at: [-24, 7], art: ['....p.', '.g..g.', 'gG.gGg'] },
    },
    tracks: () => [
      drop('basket', 500, 10_700),
      grow('grass1', 300, 10_700),
      grow('grass2', 450, 10_700),
      glide('line', [1800, { sx: .1, sy: .1, o: 0 }], [1801, { o: 1 }, swing], [3600, { sx: 1, sy: 1 }], [9200, { sx: 1, sy: 1 }, swing], [10_400, { sx: .1, sy: .1, o: 1 }], [10_500, { o: 0 }]),
      ...['kite', 'tail'].map((part) => glide(part, [1800, { x: 17, y: 12, o: 0 }], [1900, { o: 1 }, swing], [3600, { x: 0, y: 0 }], [9200, { x: 0, y: 0 }, swing], [10_400, { x: 17, y: 12, o: 1 }], [10_500, { o: 0 }])),
      ...['line', 'kite', 'tail'].map((part) => glide(part, [3600, { r: 0 }, swing], [4500, { r: 7 }, swing], [5500, { r: -6 }, swing], [6500, { r: 8 }, swing], [7500, { r: -5 }, swing], [8400, { r: 5 }, swing], [9200, { r: 0 }])),
      hold('eyes', [500, { x: -1 }], [1800, { x: -1, y: -1 }], [4600, { sy: 1.4 }], [5400, { sy: 1 }], ...blink(6200), [7000, { sy: .3 }], [8400, { sy: 1 }], [10_000, { y: 0 }], [10_900, { x: 0 }]),
      hold('left', [1700, { y: -2 }], ...beat(2000, 3600, 200, { y: -3 }, { y: -1 }), [3600, { y: -2 }], ...beat(9200, 10_400, 160, { y: -3 }, { y: -1 }), [10_400, { y: 0 }]),
      hold('right', ...beat(7000, 8400, 200, { y: -4 }, { y: -1 }), [8400, { y: 0 }]),
      glide('hop', ...leap(3650, 3, 300), ...leap(7100, 4, 300), ...leap(7600, 4, 300)),
    ],
  },
  pi: {
    time: 11_600,
    props: {
      pie: { at: [-19, 2], art: ['...YYYYYYY...', '.YyyyyyyyyyY.', 'YyynnnnnnnyyY', 'YyyynyyynyyyY', 'YyyynyyynyyyY', 'YYYYYYYYYYYYY', '.ddddddddddd.', '..ddddddddd..'] },
      rest: { at: [-19, 2], art: ['...YYYYY.....', '.YyyyyyyR....', 'YyynnnnnrR...', 'YyyynyyynR...', 'YyyynyyynR...', 'YYYYYYYYYR...', '.ddddddddddd.', '..ddddddddd..'] },
      piece: { at: [-5, 1], art: ['YYYY', 'RyyY', '.RyY', '..RY'] },
      ...Object.fromEntries(pi.map(([digit, x], i) => [`digit${i}`, { at: [x, -10] as [number, number], art: digits[digit]! }])),
    },
    tracks: () => [
      glide('pie', [400, { y: -14, o: 0 }], [401, { o: 1 }, falling], [780, { y: 0 }, rising], [870, { y: -1.5 }, falling], [960, { y: 0, o: 1 }], [6900, { o: 1 }], [6901, { o: 0 }]),
      hold('rest', [6900, { o: 1 }], [10_600, { o: .5 }], [10_750, { o: 0 }]),
      glide('piece', [6900, { x: -5, y: 2, o: 0 }], [6901, { o: 1 }, swing], [7500, { x: 1, y: 0, sx: 1, sy: 1 }], [7900, { sx: .75, sy: .75 }], [8300, { sx: .5, sy: .5 }], [8700, { sx: .25, sy: .25, o: 1 }], [8800, { o: 0 }]),
      ...pi.map((_, i) => glide(`digit${i}`, [1800 + i * 420, { y: 6, sx: .2, sy: .2, o: 0 }], [1801 + i * 420, { o: 1 }, springy], [2200 + i * 420, { y: 0, sx: 1, sy: 1 }], ...leap(5000 + i * 90, 3, 320), ...leap(9200 + i * 90, 3, 320), [10_500, { y: 0, o: 1 }, falling], [10_900, { y: -3, o: 0 }])),
      hold('eyes', [400, { x: -1 }], [800, { y: 1 }], [1800, { y: -1 }], [3500, { sy: 1.3 }], [5000, { x: 0, sy: .3 }], [6000, { x: -1, y: 1, sy: 1 }], [7500, { y: 0, sy: .3 }], [9200, { y: -1, sy: 1 }], [10_600, { x: 0, y: 0 }]),
      hold('left', ...beat(1800, 4700, 210, { y: -3 }, { y: -1 }), [4700, { y: 0 }], [6500, { y: 1 }], [6900, { y: -1 }], [8800, { y: 0 }]),
      hold('top', ...beat(7500, 8800, 130, { y: .6 }, { y: 0 }), [8800, { y: 0 }]),
      glide('hop', ...leap(5000, 4, 300), ...leap(5400, 4, 300), ...leap(9300, 3, 280)),
    ],
  },
  leapday: {
    time: 11_200,
    props: {
      page: { at: [3, -23], art: ['rrrrrrrrr', 'rwrrrrrwr', 'wwwwwwwww', 'wkkkwkkkw', 'wwwkwkwkw', 'wkkkwkkkw', 'wkwwwwwkw', 'wkkkwkkkw', 'wwwwwwwww'], origin: [7.5, -23] },
      frog: { at: [-13, 4], art: ['.ggg.ggg.', '.gkg.gkg.', '.ggggggg.', 'gGGGGGGGg', 'ggggggggg', 'gg.ggg.gg'] },
    },
    tracks: () => [
      glide('page', [300, { sy: 0, o: 0 }], [301, { o: 1 }, springy], [800, { sy: 1 }], [10_300, { sy: 1, o: 1 }, falling], [10_600, { sy: 0, o: 0 }]),
      glide('frog', [1000, { x: -30, y: 0, o: 0 }], [1001, { o: 1 }], ...along(1100, 1600, (p) => ({ x: -30 + 15 * p, y: -28 * p * (1 - p) })), [1900, { x: -15, y: 0 }], ...along(1900, 2400, (p) => ({ x: -15 + 15 * p, y: -28 * p * (1 - p) })), ...leap(5300, 7, 420), ...leap(6300, 7, 420), [9100, { x: 0, y: 0, o: 1 }], ...along(9100, 9600, (p) => ({ x: -15 * p, y: -32 * p * (1 - p) })), ...along(9750, 10_250, (p) => ({ x: -15 - 15 * p, y: -32 * p * (1 - p) })), [10_400, { o: 0 }]),
      glide('all', [3000, { x: 0, y: 0 }], ...along(3000, 4000, (p) => ({ x: -31 * p, y: -56 * p * (1 - p) })), [7400, { x: -31, y: 0 }], ...along(7400, 8400, (p) => ({ x: -31 + 31 * p, y: -56 * p * (1 - p) })), [8401, { x: 0, y: 0 }]),
      hold('eyes', [500, { x: -1, y: -1 }], [1000, { y: 0 }], [2400, { y: 1, sy: 1.3 }], [3000, { sy: 1.6 }], [4000, { x: 1, y: 0, sy: 1 }], [5700, { sy: .3 }], [6700, { sy: 1 }], [7400, { y: 1, sy: 1.6 }], [8400, { x: -1, y: 0, sy: .3 }], [9100, { sy: 1 }], [10_600, { x: 0 }]),
      hold('left', [3000, { y: -4 }], [4000, { y: 0 }], [7400, { y: -4 }], [8400, { y: 0 }], ...beat(9100, 10_200, 180, { y: -4 }, { y: -2 }), [10_200, { y: 0 }]),
      hold('right', [3000, { y: -4 }], [4000, { y: 0 }], ...beat(5300, 6700, 180, { y: -4 }, { y: -2 }), [6700, { y: 0 }], [7400, { y: -4 }], [8400, { y: 0 }]),
      glide('hop', ...squash(4000, .25), ...squash(8400, .25)),
      glide('hop', ...leap(4800, 6, 420), ...leap(5800, 6, 420)),
    ],
  },
  patrick: {
    time: 11_000,
    props: {
      green: { at: [2, -5], on: 'top', art: ['..gggggggg..', '..gggggggg..', '..gggggggg..', '..GGGyyGGG..', 'gggggggggggg'] },
      rainbow: { at: [-36, -4], art: rainbow, origin: [-10, 10] },
      pot: { at: [-15, 2], art: ['...yyyyy...', '.yyyYyyYyy.', 'DDDDDDDDDDD', '.DDDDDDDDD.', 'DDDDDDDDDDD', 'DDDDDDDDDDD', 'DDDDDDDDDDD', '.DDDDDDDDD.'] },
      coins1: { at: [-15, 0], art: ['y....y....y', '..y.....y..'] },
      coins2: { at: [-14, 0], art: ['..y...y..', 'y...y...y'] },
    },
    tracks: () => [
      wearing('green', 200, 10_700),
      drop('pot', 800, 10_000),
      glide('rainbow', [1900, { sx: .05, sy: .05, o: 0 }], [1901, { o: 1 }, springy], [2700, { sx: 1, sy: 1 }], [9500, { sx: 1, sy: 1, o: 1 }, linear], [10_100, { o: 0 }]),
      ...[1, 2].map((n) => glide(`coins${n}`, ...[0, 1, 2, 3].flatMap((i) => [[3600 + n * 400 + i * 900, { x: 0, y: 2, sx: .4, o: 0 }], [3601 + n * 400 + i * 900, { o: 1 }, rising], [3950 + n * 400 + i * 900, { y: -11, sx: 1 }, falling], [4350 + n * 400 + i * 900, { y: 2, sx: 1.4, o: 1 }], [4351 + n * 400 + i * 900, { o: 0 }]] as [number, { x?: number; y?: number; sx?: number; o?: number }, string?][]))),
      hold('eyes', [800, { x: -1 }], [1900, { y: -1, sy: 1.5 }], [3000, { sy: 1 }], [4000, { y: 0, sy: .3 }], [7600, { sy: 1 }], ...blink(8600), [9800, { x: 0, y: 0 }]),
      hold('left', [1900, { y: -4 }], [2700, { y: 0 }], ...beat(4000, 7600, 200, { y: -4 }, { y: -1 }), [7600, { y: 0 }]),
      hold('right', [1900, { y: -4 }], [2700, { y: 0 }], ...beat(4000, 7600, 200, { y: -1 }, { y: -4 }), [7600, { y: 0 }]),
      hold('odd', ...beat(4000, 7600, 200, { y: -1.5 }, { y: 0 }), [7600, { y: 0 }]),
      hold('even', ...beat(4000, 7600, 200, { y: 0 }, { y: -1.5 }), [7600, { y: 0 }]),
      glide('hop', ...leap(1950, 5, 320), ...[0, 1, 2, 3, 4, 5].flatMap((i) => leap(4000 + i * 600, 2.5, 300))),
    ],
  },
  earth: {
    time: 11_200,
    props: {
      ...Object.fromEntries(turns.map((turn) => [`globe${turn}`, { at: [-5, -12] as [number, number], art: globe(turn * 2), origin: [.5, -6.5] as [number, number] }])),
      heart1: { at: [-13, -10], art: heart },
      heart2: { at: [9, -9], art: heart },
      heart3: { at: [-10, -16], art: heart },
      sprout1: { at: [-14, 6], art: ['.g.g.', 'gg.gg', '..G..', '..G..'] },
      sprout2: { at: [-23, 5], art: ['..m..', '.mym.', '..m..', '.GG..', '..G..'] },
      sprout3: { at: [-32, 5], art: ['..y..', '.yoy.', '..y..', '..GG.', '..G..'] },
    },
    tracks: () => [
      ...turns.flatMap((turn) => [
        hold(`globe${turn}`, ...(turn ? [] : [[600, { o: 1 }]] as [number, { o: number }][]), ...spin(turn), [9800, { o: turn ? 0 : 1 }], [10_300, { o: 0 }]),
        glide(`globe${turn}`, [600, { x: -4, y: -16 }, falling], [1100, { x: 0, y: 1 }, rising], [1250, { y: -1 }, swing], [1400, { y: 0 }], [9900, { x: 0, y: 0 }, rising], [10_300, { x: -4, y: -14 }]),
      ]),
      ...[1, 2, 3].map((n) => float(`heart${n}`, 5600 + n * 500)),
      ...[1, 2, 3].map((n) => grow(`sprout${n}`, 2600 + n * 600, 10_000)),
      hold('eyes', [600, { x: -1, y: -1 }], [1500, { sy: 1.3 }], [2600, { y: 0, sy: 1 }], [3200, { y: 1 }], [5000, { y: -1 }], [5800, { sy: .3 }], [8000, { sy: 1 }], ...blink(8800), [10_300, { x: 0, y: 0 }]),
      hold('left', [600, { y: -4 }], [1100, { y: -3 }], [1250, { y: -4 }], [10_300, { y: 0 }]),
      hold('right', ...beat(5800, 8000, 220, { y: -3 }, { y: 0 }), [8000, { y: 0 }]),
      hold('top', ...beat(1500, 9800, 260, { y: .4 }, { y: 0 }), [9800, { y: 0 }]),
    ],
  },
  moonday: {
    time: 12_000,
    props: {
      glass: { at: [0, -2], on: 'top', art: ['...ssssssssss...', '..s..........s..', '.s............s.', '.s............s.', '.s............s.', '.s............s.', '.s............s.', '..s..........s..', '..ssssssssssss..'] },
      ground: { at: [-38, 9], art: ['dddDddddddDDdddddddddDdddddddddDDddddddddDdddddddddddDDd'] },
      planet: { at: [-17, -25], art: round(9, (x, y) => (land[y + 1]![x + 11] === 'g' ? 'g' : 'b')) },
      star1: { at: [-30, -19], art: ['y'] },
      star2: { at: [-4, -15], art: ['y'] },
      star3: { at: [10, -20], art: ['y'] },
      star4: { at: [-19, -13], art: ['y'] },
      lander: { at: [-34, 0], art: ['...sssss...', '..swwwwws..', '..swbbbws..', '..swwwwws..', '.yYyYyYyYy.', '.YyYyYyYyY.', '.d.......d.', 'd.........d', 'd.........d'] },
      pole: { at: [-10, -4], art: ['s', 's', 's', 's', 's', 's', 's', 's', 's', 's', 's', 's', 's', 's'] },
      flag: { at: [-9, -4], art: ['aaaaaaa', 'awwwwwa', 'awawawa', 'awwwwwa', 'aaaaaaa'], origin: [-9, -2] },
    },
    tracks: () => [
      wearing('glass', 200, 11_600),
      hold('ground', [400, { o: 1 }], [11_300, { o: 0 }]),
      hold('planet', [500, { o: .5 }], [650, { o: 1 }], [11_200, { o: 0 }]),
      ...[1, 2, 3, 4].map((n) => hold(`star${n}`, ...beat(400 + n * 90, 11_200, 420, { o: 1 }, { o: .4 }), [11_200, { o: 0 }])),
      glide('lander', [700, { y: -26, o: 0 }], [900, { o: 1 }, rising], [2600, { y: 0 }], [11_000, { o: 1 }], [11_300, { o: 0 }]),
      glide('pole', [5300, { y: -10, o: 0 }], [5400, { o: 1 }, falling], [5700, { y: 0 }], [11_000, { o: 1 }], [11_300, { o: 0 }]),
      glide('flag', [5750, { sx: 0, o: 0 }], [5751, { o: 1 }, springy], [6200, { sx: 1 }], ...beat(6400, 10_800, 350, { sx: .92 }, { sx: 1 }), [11_000, { o: 1 }], [11_300, { o: 0 }]),
      glide('hop', ...leap(3000, 11, 1300), ...leap(6500, 13, 1400), ...leap(8100, 13, 1400)),
      hold('eyes', [700, { x: -1, y: -1 }], [2600, { y: 0 }], [3000, { x: 0, sy: 1.5 }], [4300, { sy: 1 }], [5300, { x: -1 }], [6500, { x: 0, sy: .3 }], [9500, { x: -1, y: -1, sy: 1 }], [11_300, { x: 0, y: 0 }]),
      hold('left', [3000, { y: -3 }], [4300, { y: 0 }], [5300, { y: -2 }], [5700, { y: 1 }], [6100, { y: 0 }], [6500, { y: -4 }], [9500, { y: 0 }]),
      hold('right', [3000, { y: -3 }], [4300, { y: 0 }], [6500, { y: -4 }], [9500, { y: -4 }], [10_900, { y: 0 }]),
    ],
  },
  pirate: {
    time: 11_200,
    props: {
      hat: { at: [0, -6], on: 'top', art: ['......DDDD......', '...DDDDwwDDDD...', '..DDDDDwwDDDDDD.', '.DDDDDwDDwDDDDD.', 'DDDDDDDDDDDDDDDD', 'yyyyyyyyyyyyyyyy'] },
      patch: { at: [2, 1], on: 'top', art: ['kkkkkkkkkkkk', '........kkk.', '........kkk.', '.........k..'] },
      cross: { at: [-16, 5], art: ['r...r', '.r.r.', '..r..', '.r.r.', 'r...r'] },
      gold: { at: [-19, 2], art: ['..y.yyy.y..', '.yyYyyyYyy.', 'yyyyYyyyyyy'] },
      chest: { at: [-20, 5], art: ['YnnnnYYnnnnnY', 'YnnnnYYnnnnnY', 'YnnnnnnnnnnnY', 'YnnnnnnnnnnnY', 'YYYYYYYYYYYYY'] },
      lid: { at: [-20, 2], art: ['.YnnnnnnnnnY.', 'YnnnnnnnnnnnY', 'YYYYYYYYYYYYY'], origin: [-20, 5] },
      shine: { at: [-22, -7], art: ['y.......y.......y', '..y.....y.....y..', '.................', '....y.......y....'] },
    },
    tracks: () => [
      wearing('hat', 200, 10_900),
      shown('patch', 500, 10_700),
      hold('cross', [1000, { o: 1 }], [2900, { o: 0 }]),
      glide('chest', [2900, { y: 6, o: 0 }], [2901, { o: 1 }, rising], [3700, { y: 0 }], [10_200, { y: 0, o: 1 }, falling], [10_700, { y: 6, o: 0 }]),
      glide('lid', [2900, { y: 6, r: 0, o: 0 }], [2901, { o: 1 }, rising], [3700, { y: 0 }], [5000, { r: 0 }, springy], [5500, { r: -75 }], [9500, { r: -75 }, falling], [9800, { r: 0 }], [10_200, { y: 0, o: 1 }, falling], [10_700, { y: 6, o: 0 }]),
      glide('gold', [5050, { y: 3, o: 0 }], [5051, { o: 1 }, springy], [5500, { y: 0 }], [9500, { y: 0, o: 1 }], [9700, { y: 3, o: 0 }]),
      hold('shine', ...beat(5400, 9400, 260, { o: 1, y: 0 }, { o: .3, y: -1 }), [9400, { o: 0 }]),
      glide('all', [1100, { x: 0 }, swing], [1900, { x: -4 }], [4000, { x: -4 }, swing], [4600, { x: -3 }], [10_000, { x: -3 }, swing], [10_600, { x: 0 }]),
      ...steps(1100, 1860),
      hold('eyes', [1000, { x: -1, y: 1 }], [3700, { sy: 1.5 }], [4600, { sy: 1 }], [5000, { sy: 1.7 }], [6000, { y: 0, sy: .3 }], [8600, { sy: 1 }], ...blink(9200), [10_600, { x: 0 }]),
      hold('left', ...beat(2000, 2900, 150, { y: 2 }, { y: -2 }), [2900, { y: 0 }], [4700, { y: 1 }], [5000, { y: -4 }], ...beat(6000, 8600, 200, { y: -4 }, { y: -1 }), [8600, { y: 0 }]),
      hold('right', ...beat(6000, 8600, 200, { y: -1 }, { y: -4 }), [8600, { y: 0 }]),
      glide('hop', ...leap(5000, 5, 320), ...leap(6100, 4, 300), ...leap(6700, 4, 300), ...leap(7300, 4, 300)),
    ],
  },
  autumn: {
    time: 11_600,
    props: {
      moon: { at: [-24, -25], art: round(15, (x, y) => (Math.hypot(x - 4, y - 5) < 2 || Math.hypot(x - 10, y - 9) < 2.4 || Math.hypot(x - 9, y - 3) < 1.2 ? 'Y' : 'y')), origin: [-16.5, -17.5] },
      cloud: { at: [-36, -15], art: ['.....ssss.......', '..sssssssss.....', 'ssssssssssssssss'] },
      rabbit: { at: [-22, 1], art: ['.....w.w..', '.....w.w..', '.....m.m..', '.....wwww.', '.....wwkw.', '..wwwwwwwm', '.wwwwwwww.', 'wwwwwwwww.', '.wwww.www.'] },
      cake1: { at: [-9, 6], art: ['.YYYYY.', 'YoYoYoY', 'ooooooo', 'YYYYYYY'] },
      cake2: { at: [-9, 6], art: ['....YY.', '..oYoYo', '.oooooo', '.YYYYYY'] },
    },
    tracks: () => [
      glide('moon', [300, { y: 14, sx: .7, sy: .7, o: 0 }, rising], [1800, { y: 0, sx: 1, sy: 1, o: 1 }], [10_400, { o: 1 }], [11_100, { o: 0 }]),
      glide('cloud', [600, { x: 0, o: 0 }], [1400, { o: .8 }, linear], [9900, { x: 24, o: .8 }, linear], [10_700, { x: 26, o: 0 }]),
      drop('cake1', 1900, 5600),
      hold('cake2', [5600, { o: 1 }], [10_500, { o: 0 }]),
      glide('rabbit', [2900, { x: -20, y: 0, o: 0 }], [2901, { o: 1 }], ...[0, 1, 2, 3].flatMap((i) => along(3000 + i * 420, 3340 + i * 420, (p) => ({ x: -20 + 5 * (i + p), y: -20 * p * (1 - p) }))), ...leap(6400, 4, 300), ...leap(6900, 4, 300), ...leap(7400, 4, 300), [10_300, { y: 0, o: 1 }, falling], [10_700, { y: 6, o: 0 }]),
      hold('eyes', [400, { x: -1, y: -1 }], [2300, { y: 1 }], [2900, { y: 0 }], [4400, { sy: 1.4 }], [5000, { y: 1, sy: 1 }], [5700, { sy: .3 }], [7700, { y: -1, sy: 1 }], ...blink(8800), [10_700, { x: 0, y: 0 }]),
      hold('left', ...beat(3400, 4600, 200, { y: -4 }, { y: -2 }), [4600, { y: 0 }], [5300, { y: 1 }], [5600, { y: -1 }], [6300, { y: 0 }], [8000, { y: -4 }], [9400, { y: 0 }]),
      hold('top', ...beat(5700, 6400, 130, { y: .6 }, { y: 0 }), [6400, { y: 0 }]),
      glide('hop', ...leap(6400, 4, 300), ...leap(6900, 4, 300), ...leap(7400, 4, 300)),
    ],
  },
  thanksgiving: {
    time: 11_200,
    props: {
      leaves1: { at: [-30, -9], art: leaves },
      leaves2: { at: [-26, -9], art: leaves },
      tail: { at: [-27, -3], art: ['...o.r.o...', '.oyrrorryo.', 'oyrroyorryo', 'ryoyrrryoyr', 'oyryoyoyryo', '.yoyrrryoy.', '..oyryryo..', '...oyryo...'], origin: [-21.5, 5] },
      bird: { at: [-23, 0], art: ['......nnn.', '......nkny', '......nnr.', '......nnr.', '.nnnnnnn..', 'nnYnnnnn..', 'nYYYnnnn..', '.nnnnnn...'] },
      feet1: { at: [-23, 8], art: ['..Y..Y....', '..YY.YY...'] },
      feet2: { at: [-23, 8], art: ['.Y....Y...', '.YY...YY..'] },
    },
    tracks: () => {
      const walk = (part: string): Track => glide(part, [900, { x: -22 }, linear], [3200, { x: 0 }], [8600, { x: 0 }, linear], [10_500, { x: -22 }]);
      return [
        ...[1, 2].map((n) => glide(`leaves${n}`, ...[0, 1].flatMap((i) => [[300 + n * 1700 + i * 3600, { x: 0, y: -8, o: 0 }], [800 + n * 1700 + i * 3600, { x: 2, o: 1 }, swing], [2000 + n * 1700 + i * 3600, { x: -2, y: 5, o: 1 }, swing], [3400 + n * 1700 + i * 3600, { x: 2, y: 16, o: 0 }]] as [number, { x: number; y?: number; o?: number }, string?][]))),
        ...['tail', 'bird', 'feet1', 'feet2'].map(walk),
        glide('tail', [900, { sx: .5, sy: .5, o: 0 }], [1100, { o: 1 }], [3700, { sx: .5, sy: .5 }, springy], [4200, { sx: 1, sy: 1 }], ...beat(5000, 7000, 200, { sx: .92, sy: .95 }, { sx: 1, sy: 1 }), [8000, { sx: 1, sy: 1 }, falling], [8300, { sx: .5, sy: .5 }], [10_300, { o: 1 }], [10_500, { o: 0 }]),
        glide('bird', [900, { o: 0 }], [1100, { o: 1 }], [10_300, { o: 1 }], [10_500, { o: 0 }]),
        hold('bird', ...beat(1000, 3200, 150, { y: 0 }, { y: -.7 }), [3200, { y: 0 }], ...beat(5000, 7000, 200, { y: -1 }, { y: 0 }), [7000, { y: 0 }], ...beat(8600, 10_500, 150, { y: 0 }, { y: -.7 }), [10_500, { y: 0 }]),
        hold('feet1', ...beat(1050, 3150, 150, { o: 1 }, { o: 0 }), [3200, { o: 1 }], ...beat(8600, 10_400, 150, { o: 0 }, { o: 1 }), [10_400, { o: 0 }]),
        hold('feet2', ...beat(1050, 3150, 150, { o: 0 }, { o: 1 }), [3200, { o: 0 }], ...beat(8600, 10_400, 150, { o: 1 }, { o: 0 }), [10_400, { o: 0 }]),
        hold('eyes', [900, { x: -1 }], [3700, { sy: 1.7 }], [4700, { sy: .3 }], [7100, { sy: 1 }], ...blink(8000), [10_500, { x: 0 }]),
        hold('left', [3700, { y: -4 }], [4300, { y: 0 }], ...beat(5000, 7000, 200, { y: -3 }, { y: 0 }), [7000, { y: 0 }], ...beat(8700, 9900, 200, { y: -4 }, { y: -2 }), [9900, { y: 0 }]),
        hold('right', [3700, { y: -4 }], [4300, { y: 0 }], ...beat(5000, 7000, 200, { y: 0 }, { y: -3 }), [7000, { y: 0 }]),
        glide('hop', ...leap(3700, 5, 320), ...[0, 1, 2, 3, 4].flatMap((i) => leap(5000 + i * 400, 2, 200))),
      ];
    },
  },
  hanukkah: {
    time: 11_600,
    props: {
      stand: { at: [-24, 0], art: ['y.y.y.y.y.y.y.y.y', 'y.y.y.yyyyy.y.y.y', 'y.y.y...y...y.y.y', 'y.y.yyyyyyyyy.y.y', 'y.y.....y.....y.y', 'y.yyyyyyyyyyyyy.y', 'y.......y.......y', 'yyyyyyyyyyyyyyyyy', '........y........', '.....yyyyyyy.....'] },
      candles: { at: [-24, -4], art: ['........b........', '........b........', 'b.b.b.b.b.b.b.b.b', 'b.b.b.b.b.b.b.b.b'] },
      helper: { at: [-16, -6], art: ['y', 'o'] },
      ...Object.fromEntries(branches.map((x, i) => [`light${i}`, { at: [x, -4] as [number, number], art: ['y', 'o'] }])),
      dreidel: { at: [-6, 3], art: ['..B..', 'bbbbb', 'bwwwb', 'bbwbb', 'bbwbb', '.bbb.', '..b..'], origin: [-3.5, 10] },
      glow: { at: [-31, -11], art: ['y.............................y', '...............................', '...............................', '...y.......................y...'] },
    },
    tracks: () => [
      drop('stand', 300, 10_500),
      drop('candles', 450, 10_500),
      ...['helper', ...branches.map((_, i) => `light${branches.length - 1 - i}`)].map((part, i) => hold(part, [1500 + i * 330, { o: 1 }], ...beat(1700 + i * 330, 10_500, 210, { sy: 1 }, { sy: 1.4 }, { sy: .9 }), [10_500, { o: 0, sy: 1 }])),
      hold('glow', ...beat(4500, 10_400, 420, { o: .9 }, { o: .3 }), [10_400, { o: 0 }]),
      glide('dreidel', [5200, { x: 4, y: -12, o: 0 }], [5201, { o: 1 }, falling], [5600, { x: 0, y: 0, r: 0 }], [8300, { r: 0 }, swing], [8600, { r: 14 }, swing], [8900, { r: -16 }, falling], [9200, { r: -24 }], [10_300, { o: 1 }], [10_600, { o: 0 }]),
      hold('dreidel', ...beat(5600, 8300, 60, { sx: 1 }, { sx: .5 }, { sx: .15 }, { sx: .5 }), [8300, { sx: 1 }]),
      hold('eyes', [300, { x: -1 }], [1500, { y: -1 }], [4700, { sy: .3 }], [5200, { y: 1, sy: 1 }], [7000, { sy: 1.4 }], [9200, { sy: .3 }], [10_000, { sy: 1 }], [10_700, { x: 0, y: 0 }]),
      hold('left', [1300, { y: -4 }], [4400, { y: 0 }], [5200, { y: -3 }], [5600, { y: 0 }], ...beat(9200, 10_100, 180, { y: -4 }, { y: -1 }), [10_100, { y: 0 }]),
      hold('right', ...beat(9200, 10_100, 180, { y: -1 }, { y: -4 }), [10_100, { y: 0 }]),
      glide('hop', ...leap(4700, 4, 300), ...leap(9200, 4, 300), ...leap(9650, 4, 300)),
    ],
  },
  friday: {
    time: 11_600,
    props: {
      tail: { at: [-23, -2], art: ['DD.', 'D..', 'D..', 'D..', 'DD.', '.DD'], origin: [-21, 4] },
      cat: { at: [-22, -1], art: ['.........D...D', '.........DD.DD', '.........DDDDD', '.........DyDyD', '.........DDmDD', '.DDDDDDDDDDDD.', 'DDDDDDDDDDDD..', 'DDDDDDDDDDD...', '.DDDDDDDDDD...'] },
      lids: { at: [-12, 2], art: ['D.D'] },
      paws1: { at: [-22, 8], art: ['.D.D....D.D...', '.D.D....D.D...'] },
      paws2: { at: [-22, 8], art: ['..DD.....DD...', '.D..D...D..D..'] },
      number: { at: [-23, -17], art: ['.y..yyy', 'yy....y', '.y..yyy', '.y....y', 'yyy.yyy'] },
      heart1: { at: [-9, -6], art: heart },
      heart2: { at: [-3, -9], art: heart },
      sweat: { at: [15, -3], art: ['.b', 'bb', 'bb'] },
    },
    tracks: () => {
      const walk = (part: string): Track => glide(part, [1000, { x: -24 }, linear], [3200, { x: -5 }], [5200, { x: -5 }, linear], [6000, { x: 6 }], [9000, { x: 6 }, linear], [10_800, { x: -24 }]);
      return [
        glide('number', [400, { sx: .2, sy: .2, o: 0 }], [401, { o: 1 }, springy], [900, { sx: 1, sy: 1 }], [4600, { y: 0, o: 1 }, falling], [5000, { y: -3, o: 0 }]),
        ...['tail', 'cat', 'lids', 'paws1', 'paws2'].map(walk),
        hold('cat', [1100, { o: 1 }], [10_700, { o: 0 }]),
        hold('tail', [1100, { o: 1 }], ...beat(1200, 10_600, 260, { r: 0 }, { r: 8 }, { r: 0 }, { r: -10 }), [10_700, { o: 0 }]),
        hold('lids', [4000, { o: 1 }], [4150, { o: 0 }], [6100, { o: 1 }], [8900, { o: 0 }]),
        hold('paws1', ...beat(1100, 3200, 150, { o: 1 }, { o: 0 }), [3200, { o: 1 }], ...beat(5200, 6000, 150, { o: 0 }, { o: 1 }), [6000, { o: 1 }], ...beat(9000, 10_700, 150, { o: 0 }, { o: 1 }), [10_700, { o: 0 }]),
        hold('paws2', ...beat(1100, 3200, 150, { o: 0 }, { o: 1 }), [3200, { o: 0 }], ...beat(5200, 6000, 150, { o: 1 }, { o: 0 }), [6000, { o: 0 }], ...beat(9000, 10_700, 150, { o: 1 }, { o: 0 }), [10_700, { o: 0 }]),
        shown('sweat', 2400, 5400),
        float('heart1', 6500),
        float('heart2', 7300),
        hold('all', ...beat(2400, 5000, 70, { x: .4 }, { x: -.4 }), [5000, { x: 0 }]),
        hold('eyes', [400, { x: -1, y: -1 }], [1200, { y: 0 }], [2400, { sy: 1.6 }], [5400, { sy: 1 }], [6200, { y: 1, sy: .3 }], [8900, { y: 0, sy: 1 }], ...blink(9800), [10_800, { x: 0 }]),
        hold('left', [2400, { y: -3 }], [5000, { y: 0 }], ...beat(6200, 8600, 240, { y: 0 }, { y: 1.5 }), [8600, { y: 0 }], ...beat(9100, 10_300, 200, { y: -4 }, { y: -2 }), [10_300, { y: 0 }]),
        hold('right', [2400, { y: -3 }], [5000, { y: 0 }]),
      ];
    },
  },
  diwali: {
    time: 11_600,
    props: {
      ...Object.fromEntries(lamps.flatMap((x, i) => [[`lamp${i}`, { at: [x, 7] as [number, number], art: ['rRrRrRr', '.rrrrr.', '..RRR..'] }], [`flame${i}`, { at: [x + 2, 3] as [number, number], art: flame }]])),
      ring1: { at: [-32, -20], art: colored('m'), origin: [-26.5, -14.5] },
      ring2: { at: [-13, -25], art: colored('y'), origin: [-7.5, -19.5] },
      ring3: { at: [-24, -17], art: colored('g'), origin: [-18.5, -11.5] },
      ring4: { at: [-6, -19], art: colored('p'), origin: [-.5, -13.5] },
      ring5: { at: [-34, -24], art: colored('o'), origin: [-28.5, -18.5] },
      ring6: { at: [-18, -22], art: colored('b'), origin: [-12.5, -16.5] },
      stick: { at: [0, -6], art: ['s', 's', 's', 's', 's', 's'] },
      spark1: { at: [-2, -9], art: ['y.w.y', '.yyy.', 'wyoyw', '.yyy.', 'y.w.y'] },
      spark2: { at: [-2, -9], art: ['..y..', 'y.w.y', '.wyw.', 'y.w.y', '..y..'] },
    },
    tracks: () => [
      ...lamps.flatMap((_, i) => [drop(`lamp${i}`, 300 + i * 180, 10_500), burn(`flame${i}`, 1600 + i * 450, 10_500)]),
      ...[1, 2, 3, 4, 5, 6].map((n) => burst(`ring${n}`, 3300 + n * 850)),
      shown('stick', 3500, 9900),
      hold('spark1', ...beat(3800, 9600, 160, { o: 1 }, { o: 0 }), [9600, { o: 0 }]),
      hold('spark2', ...beat(3880, 9600, 160, { o: 1 }, { o: 0 }), [9640, { o: 0 }]),
      hold('eyes', [300, { x: -1 }], [1600, { y: 1 }], [3500, { y: -1 }], [4200, { sy: 1.4 }], [6000, { sy: .3 }], [7600, { sy: 1 }], [9900, { y: 0 }], ...blink(10_200), [10_700, { x: 0 }]),
      hold('left', [3500, { y: -4 }], [9900, { y: 0 }]),
      hold('right', ...beat(6000, 7600, 200, { y: -4 }, { y: -1 }), [7600, { y: 0 }]),
      glide('hop', ...squash(10_000, .1)),
    ],
  },
};
