import { along, beat, blink, falling, glide, hold, leap, letter, linear, note, puff, rising, shown, springy, squash, steps, swing, type Act, type Key, type Pose, type Track } from './motion.ts';
import { pastimes } from './pastimes.ts';

export const entrances: Record<'arrive' | 'peek', Act> = {
  arrive: {
    time: 3600,
    high: true,
    props: { chute: { at: [0, -9], on: 'hop', art: ['....rrwwwwrr....', '..rrrrwwwwrrrr..', '.rrrrrwwwwrrrrr.', 'rrrrrrwwwwrrrrrr', 'r.rr.ww..ww.rr.r', '.d............d.', '..d..........d..', '..d..........d..', '...d........d...'] } },
    tracks: () => [
      shown('chute', 0, 3150),
      glide('all', [0, { y: -64 }, linear], [2500, { y: 0 }]),
      glide('hop', [0, { x: -22, r: 9 }, swing], [850, { x: 4, r: -8 }, swing], [1700, { x: -6, r: 6 }, swing], [2500, { x: 0, r: 0 }]),
      glide('hop', ...squash(2500, .4)),
      hold('left', [0, { y: -4 }], [2560, { y: 1 }], [2850, { y: 0 }]),
      hold('right', [0, { y: -4 }], [2560, { y: 1 }], [2850, { y: 0 }]),
      hold('odd', ...beat(0, 2400, 260, { y: -1 }, { y: 0 }), [2400, { y: 0 }]),
      hold('even', ...beat(0, 2400, 260, { y: 0 }, { y: -1 }), [2400, { y: 0 }]),
      hold('eyes', [0, { y: 1 }], [2500, { y: 0, sy: .2 }], [2800, { sy: 1 }], [3000, { x: -1 }], [3400, { x: 0 }]),
      glide('chute', [2500, { x: 0, y: 0, sy: 1 }, falling], [2850, { x: -9, y: 9, sy: .35 }, falling], [3150, { x: -16, y: 9, sy: .1 }]),
    ],
  },
  peek: {
    time: 3300,
    tracks: () => [
      glide('all', [0, { y: 11 }, rising], [350, { y: 5.5 }], [1750, { y: 5.5 }, falling], [1900, { y: 11 }], [2150, { y: 11 }, rising], [2420, { y: -5 }, falling], [2640, { y: 0 }]),
      glide('hop', ...squash(2640)),
      hold('eyes', [500, { x: -1 }], [900, { x: 1 }], [1300, { x: 0 }], ...blink(1450)),
      hold('left', [2200, { y: -4 }], [2640, { y: 1 }], [2900, { y: 0 }]),
      hold('right', [2200, { y: -4 }], [2640, { y: 1 }], [2900, { y: 0 }]),
    ],
  },
};

export const acts: Record<string, Act> = {
  coffee: {
    time: 9000,
    props: {
      mug: { at: [-5, 3], art: ['bnnb.', 'bbbbb', 'bbbbb', 'bbbb.'], origin: [-2, 6] },
      steam: { at: [-4, -3], art: ['.s.', 's..', '.s.', '..s'] },
    },
    tracks: () => [
      shown('mug', 200, 7000),
      glide('mug', [200, { y: 3 }, springy], [500, { y: 0 }], [1700, { x: 0, y: 0, r: 0 }, swing], [2050, { x: 7, y: 1, r: 28 }], [2900, { x: 7, y: 1, r: 28 }, swing], [3200, { x: 0, y: 0, r: 0 }], [4000, { x: 0, y: 0, r: 0 }, swing], [4300, { x: 7, y: 0, r: 50 }], [5500, { x: 7, y: 0, r: 62 }, swing], [5800, { x: 0, y: 0, r: 0 }], [6700, { y: 0 }, falling], [6950, { y: 3 }]),
      hold('steam', ...beat(600, 1700, 180, { o: .9, y: 0 }, { o: .7, y: -1 }, { o: .35, y: -2 }), [1700, { o: 0, y: 0 }], ...beat(3300, 4000, 180, { o: .9, y: 0 }, { o: .7, y: -1 }, { o: .35, y: -2 }), [4000, { o: 0, y: 0 }]),
      hold('left', [200, { y: 1 }], [500, { y: 0 }], [1800, { x: 1, y: 1 }], [3200, { x: 0, y: 0 }], [4100, { x: 1, y: 1 }], [5800, { x: 0, y: 0 }], [7100, { y: -4 }], [7250, { y: 0 }], [7400, { y: -4 }], [7550, { y: 0 }], [7700, { y: -4 }], [7950, { y: 0 }]),
      hold('right', [7100, { y: -4 }], [7250, { y: 0 }], [7400, { y: -4 }], [7550, { y: 0 }], [7700, { y: -4 }], [7950, { y: 0 }]),
      hold('eyes', [500, { x: -1 }], [1950, { x: 0, sy: .2 }], [3150, { x: -1, sy: 1 }], [4200, { x: 0, sy: .2 }], [5800, { sy: 1 }], [6200, { sy: 1.6 }], [7900, { sy: 1 }]),
      hold('top', ...beat(6200, 7000, 60, { x: -.4 }, { x: .4 }), [7000, { x: 0 }]),
      glide('hop', ...leap(7050, 7, 300), ...leap(7350, 7, 300), ...leap(7650, 9, 340)),
      glide('hop', ...squash(7990)),
    ],
  },
  nap: {
    time: 11000,
    props: {
      cap: { at: [4, -5], on: 'top', art: ['.......bb..', '.....bbbbb.', '...bbbbb.bb', '..bbbbbb..w', '.wwwwwwww..'] },
      z1: { at: [15, -2], art: letter },
      z2: { at: [15, -2], art: letter },
      z3: { at: [15, -2], art: letter },
      start: { at: [16, -5], art: ['yy', 'yy', 'yy', '..', 'yy'] },
    },
    tracks: () => [
      hold('eyes', ...blink(300), [900, { sy: .5 }], [1700, { sy: .15, y: .6 }], [8900, { sy: 1.6, y: 0 }], [10100, { sy: 1 }], [10300, { x: -1 }], [10700, { x: 0 }]),
      glide('cap', [1100, { y: -4, o: 0 }, falling], [1400, { y: 0, o: 1 }], [8900, { y: 0 }, rising], [9080, { y: -5 }, falling], [9260, { y: 0 }], [9600, { y: 0, o: 1 }, falling], [9890, { y: -4, o: 0 }]),
      glide('top', [1300, { y: 0 }, swing], [1900, { y: 2 }], [8900, { y: 2 }], [8950, { y: 0 }]),
      glide('top', [2200, { sx: 1, sy: 1 }, swing], [3000, { sx: 1.03, sy: 1.09 }, swing], [3900, { sx: 1, sy: 1 }, swing], [4700, { sx: 1.03, sy: 1.09 }, swing], [5600, { sx: 1, sy: 1 }, swing], [6400, { sx: 1.03, sy: 1.09 }, swing], [7300, { sx: 1, sy: 1 }, swing], [8100, { sx: 1.03, sy: 1.09 }, swing], [8900, { sx: 1, sy: 1 }]),
      hold('left', [1900, { y: 1 }], [8900, { y: -3 }], [9300, { y: 0 }]),
      hold('right', [1900, { y: 1 }], [8900, { y: -3 }], [9300, { y: 0 }]),
      ...[['z1', 2700], ['z2', 4500], ['z3', 6300]].map(([part, at]) => glide(String(part), [Number(at), { x: 0, y: 0, sx: .4, sy: .4, o: 0 }, linear], [Number(at) + 350, { x: 1, y: -1, sx: .55, sy: .55, o: 1 }, linear], [Number(at) + 1700, { x: 3, y: -6, sx: 1, sy: 1, o: .8 }, linear], [Number(at) + 2300, { x: 2, y: -8, o: 0 }])),
      glide('hop', ...leap(8900, 6, 360)),
      glide('hop', ...squash(9260)),
      shown('start', 8900, 9800),
    ],
  },
  bug: {
    time: 9600,
    props: {
      beetle: { at: [-14, 6], art: ['..rrr...', '.rRrRrdd', 'rrrRrrdd', '.d.d.d..'], origin: [-10, 10] },
      check: { at: [-13, -10], art: ['......g', '.....gg', 'g...gg.', 'gg.gg..', '.ggg...', '..g....'] },
      spark: { at: [-19, 5], art: ['y.............y', '.y...........y.', '...............', 'y.............y'] },
    },
    tracks: (room) => {
      const far = Math.min(room - 6, 34);
      return [
        shown('beetle', 200, 5300),
        glide('beetle', ...along(200, 2600, (p) => ({ x: -far * (1 - p), y: Math.floor(p * 16) % 2 ? -.5 : 0 }))),
        hold('beetle', [4020, { sx: 1.4, sy: .3 }], [5300, { sx: 1, sy: 1 }]),
        hold('eyes', ...blink(400), [900, { x: -1 }], [2700, { x: -1, sy: .6 }], [4020, { x: 0, y: 1, sy: 1 }], [4700, { y: 0, sy: 1 }], [5000, { sy: .2 }], [6300, { sy: 1 }], [6500, { x: 1 }], [8300, { x: 0 }]),
        glide('top', [2700, { y: 0 }, swing], [3000, { y: 1.8 }], [3500, { y: 1.8 }], [3560, { y: 0 }]),
        hold('top', ...beat(3050, 3500, 70, { x: -.5 }, { x: .5 }), [3500, { x: 0 }]),
        glide('all', [3520, { x: 0 }, linear], [4020, { x: -17 }], [6500, { x: -17 }, linear], [8200, { x: 0 }]),
        glide('hop', ...leap(3520, 10, 500), ...leap(4900, 4, 280), ...leap(5180, 4, 280)),
        glide('hop', ...squash(4020, .35)),
        shown('spark', 4020, 4300),
        shown('check', 4700, 6300),
        glide('check', [4700, { sx: .2, sy: .2 }, springy], [5000, { sx: 1, sy: 1 }]),
        hold('left', [3520, { y: -4 }], [4020, { y: 1 }], [4900, { y: -4 }], [6200, { y: 0 }]),
        hold('right', [3520, { y: -4 }], [4020, { y: 1 }], [4900, { y: -4 }], [6200, { y: 0 }]),
        ...steps(6500, 8160),
      ];
    },
  },
  juggle: {
    time: 9000,
    props: { ball1: { at: [-1, 2], art: ['rr', 'rr'] }, ball2: { at: [-1, 2], art: ['yy', 'yy'] }, ball3: { at: [-1, 2], art: ['bb', 'bb'] } },
    tracks: () => {
      const turn = 1200;
      const at = (time: number, height: number): Pose => {
        const half = (((time % turn) + turn) % turn) / (turn / 2);
        const p = half % 1;
        return { x: half < 1 ? p * 16 : 16 - p * 16, y: -4 * height * p * (1 - p) };
      };
      const bonk = (p: number): Pose => {
        if (p < .35) return { x: 24 * p, y: -4 * 8 * (p / .35) * (1 - p / .35) - 4 * (p / .35) };
        if (p < .62) return { x: 8.4 - 40 * (p - .35), y: -4 - 60 * (p - .35) * (.62 - p) * 4 + 10 * ((p - .35) / .27) };
        return { x: -2.4 - 42 * (p - .62), y: 6 };
      };
      const balls = [0, 1, 2].map((i) => {
        const from = 500 + i * 400;
        const to = 500 + 5 * turn + i * 400;
        return [shown(`ball${i + 1}`, from - 250, i === 2 ? 8700 : to + 350), glide(`ball${i + 1}`, ...along(from, to, (p) => at((to - from) * p, 11)), ...(i === 2 ? along(7310, 8700, bonk) : []))];
      });
      return [
        ...balls.flat(),
        hold('left', ...beat(500, 7300, 200, { y: -1.5 }, { y: .5 }, { y: 0 }), [7300, { y: 0 }], [7900, { y: -4 }], [8400, { y: 0 }]),
        hold('right', ...beat(600, 7300, 200, { y: 0 }, { y: -1.5 }, { y: .5 }), [7300, { y: 0 }], [7900, { y: -4 }], [8400, { y: 0 }]),
        hold('eyes', ...beat(600, 7200, 300, { x: -1, y: -1 }, { x: 1, y: -1 }), [7300, { x: 0, y: -1 }], [7800, { y: 0, sy: .2 }], [8250, { sy: 1, x: -1 }], [8800, { x: 0 }]),
        glide('hop', ...squash(7800, .25)),
      ];
    },
  },
  dance: {
    time: 9000,
    props: {
      phones: { at: [1, -2], on: 'top', art: ['...dddddddd...', '.dd........dd.', 'pp..........pp', 'pp..........pp', 'pp..........pp'] },
      note1: { at: [-6, 0], art: note },
      note2: { at: [17, -1], art: note },
      note3: { at: [-7, 0], art: note },
      note4: { at: [18, 0], art: note },
    },
    tracks: () => [
      glide('phones', [200, { y: -5, o: 0 }, falling], [450, { y: 0, o: 1 }], [8400, { y: 0, o: 1 }, rising], [8690, { y: -5, o: 0 }]),
      hold('top', [450, { y: .5 }], [600, { y: 0 }], ...beat(900, 3300, 150, { x: -1, y: .5 }, { x: -1, y: 0 }, { x: 1, y: .5 }, { x: 1, y: 0 }), ...beat(4500, 7500, 150, { x: -1, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 0 }), [7500, { x: 0, y: 0 }]),
      hold('left', ...beat(900, 3300, 300, { y: -4 }, { y: 0 }), [3300, { y: -2 }], ...beat(4500, 7500, 150, { y: -4 }, { y: -2 }, { y: 0 }, { y: -2 }), [7500, { y: -4 }], [8200, { y: 0 }]),
      hold('right', ...beat(900, 3300, 300, { y: 0 }, { y: -4 }), [3300, { y: -2 }], ...beat(4500, 7500, 150, { y: 0 }, { y: -2 }, { y: -4 }, { y: -2 }), [7500, { y: -1 }], [8200, { y: 0 }]),
      hold('odd', ...beat(900, 3300, 300, { y: -1 }, { y: 0 }), [3300, { y: 0 }], ...beat(4500, 7500, 150, { y: -1 }, { y: 0 }), [7500, { y: 0 }]),
      hold('even', ...beat(900, 3300, 300, { y: 0 }, { y: -1 }), [3300, { y: 0 }], ...beat(4500, 7500, 150, { y: 0 }, { y: -1 }), [7500, { y: 0 }]),
      glide('hop', ...leap(3400, 6, 900)),
      hold('hop', ...beat(3450, 4290, 70, { sx: .7 }, { sx: .25 }, { sx: .7 }, { sx: 1 }), [4290, { sx: 1 }]),
      hold('eyes', [900, { sy: .3 }], [3300, { sy: 1 }], ...[3520, 3800, 4080].flatMap((at): Key[] => [[at, { o: 0 }], [at + 140, { o: 1 }]]), [4500, { sy: .3 }], [7500, { sy: 1 }], [7600, { x: -1 }], [8200, { x: 0 }]),
      ...[['note1', 1000, -1], ['note2', 1900, 1], ['note3', 4700, -1], ['note4', 5700, 1]].map(([part, at, side]) => glide(String(part), [Number(at), { x: 0, y: 3, o: 0 }, linear], [Number(at) + 250, { x: Number(side), y: 1, o: 1 }, swing], [Number(at) + 900, { x: Number(side) * 3, y: -2 }, swing], [Number(at) + 1500, { x: Number(side), y: -4 }, swing], [Number(at) + 2000, { x: Number(side) * 3, y: -6, o: 0 }])),
    ],
  },
  jetpack: {
    time: 9400,
    high: true,
    props: {
      pack: { at: [0, -1], on: 'hop', behind: true, art: ['.rr..........rr.', 'rrrr........rrrr', 'ssss........ssss', 'sdss........ssds', 'sdss........ssds', 'ssss........ssss', 'ssss........ssss', 'ssss........ssss', '.DD..........DD.'] },
      fire: { at: [0, 8], on: 'hop', behind: true, art: ['.yy..........yy.', 'yyyy........yyyy', 'ryyr........ryyr', '.rr..........rr.', '.r............r.'], origin: [8, 8] },
      cloud1: { at: [-4, 7], art: puff },
      cloud2: { at: [16, 7], art: puff },
    },
    tracks: () => [
      shown('pack', 200, 9000),
      glide('pack', [200, { y: 9 }, springy], [550, { y: 0 }], [8500, { y: 0 }, falling], [8990, { y: 11 }]),
      hold('fire', [900, { o: 1, sy: .4 }], [1000, { o: 0 }], [1200, { o: 1, sy: .5 }], [1300, { o: 0 }], ...beat(1600, 7000, 80, { o: 1, sy: 1 }, { o: 1, sy: .65 }, { o: 1, sy: .85 }), ...beat(7000, 7600, 80, { o: 1, sy: .5 }, { o: 1, sy: .3 }), [7600, { o: 0, sy: 1 }]),
      hold('top', ...beat(1600, 2200, 50, { x: -.5 }, { x: .5 }), [2200, { x: 0 }]),
      glide('all', [2100, { x: 0, y: 0 }, falling], [3100, { x: 0, y: -26 }, swing], [3900, { x: -14, y: -22 }, swing], [4800, { x: -26, y: -28 }, swing], [5700, { x: -10, y: -23 }, swing], [6400, { x: 0, y: -19 }, swing], [7600, { x: 0, y: 0 }]),
      glide('hop', [3100, { r: 0 }, swing], [3900, { r: -12 }, swing], [4800, { r: 0 }, swing], [5500, { r: 12 }, swing], [6400, { r: 0 }]),
      glide('hop', ...squash(7600)),
      ...['cloud1', 'cloud2'].map((part, i) => glide(part, [1700, { x: 0, sx: .4, sy: .4, o: 0 }, rising], [2100, { x: i ? 2 : -2, sx: 1.2, sy: 1.2, o: .9 }, rising], [3000, { x: i ? 7 : -7, sx: 1.7, sy: 1.7, o: 0 }], [7400, { x: 0, sx: .5, sy: .5, o: 0 }, rising], [7600, { x: i ? 2 : -2, sx: 1.1, sy: 1.1, o: .8 }, rising], [8300, { x: i ? 5 : -5, sx: 1.4, sy: 1.4, o: 0 }])),
      hold('eyes', [600, { x: -1, y: 1 }], [900, { x: 0, y: 0, sy: 1.4 }], [1600, { sy: .5 }], [3100, { sy: 1, y: 1 }], [3700, { x: -1, y: 0 }], [5000, { x: 1 }], [6400, { x: 0, y: 1 }], [7600, { y: 0, sy: .2 }], [7900, { sy: 1 }]),
      hold('right', [4000, { y: -4 }], [4150, { y: -2 }], [4300, { y: -4 }], [4450, { y: -2 }], [4600, { y: -4 }], [4800, { y: 0 }]),
      hold('odd', [2200, { y: -.6 }], [7550, { y: 0 }]),
      hold('even', [2200, { y: .3 }], [7550, { y: 0 }]),
    ],
  },
  hat: {
    time: 9600,
    props: {
      hat: { at: [0, -7], art: ['...PPPPPPPPPP...', '...PPPPPPPPPP...', '...PPPPPPPPPP...', '...PPPPPPPPPP...', '...yyyyyyyyyy...', 'PPPPPPPPPPPPPPPP', 'PPPPPPPPPPPPPPPP'], origin: [8, 0] },
      stars: { at: [-7, -9], art: ['..y..........................', '.yyy.......................y.', '..y.......................yyy', '...........................y.', '.............................', 'y............................', '..........................y..'] },
    },
    tracks: (room) => {
      const away = -Math.min(room - 8, 30);
      const under = (at: number, x: number): Key[] => [[at, { sx: 1, sy: 1, x }, falling], [at + 420, { sx: .8, sy: .02, x }]];
      const out = (at: number, x: number): Key[] => [[at, { sx: .8, sy: .02, x }, rising], [at + 260, { sx: 1, sy: 1, x }]];
      const hops = (from: number, start: number, end: number): Key[] => Array.from({ length: 8 }, (_, i): Key[] => [[from + i * 130, { x: start + ((end - start) * i) / 8, y: 10 }, rising], [from + i * 130 + 65, { x: start + ((end - start) * (i + .5)) / 8, y: 7 }, falling]]).flat();
      return [
        glide('hat', [200, { x: 0, y: -3, o: 0 }, falling], [600, { y: 0, o: 1 }], [1700, { x: 0, y: 0 }, falling], [2120, { x: 0, y: 10 }], ...hops(2600, 0, away), [3640, { x: away, y: 10 }], [4300, { x: away, y: 10 }, rising], [4480, { y: -3 }, falling], [4760, { y: 0 }], [5900, { x: away, y: 0 }, falling], [6320, { y: 10 }], ...hops(6600, away, 0), [7640, { x: 0, y: 10 }], [7900, { x: 0, y: 10 }, rising], [8080, { y: -3 }, falling], [8300, { y: 0 }], [8800, { x: 0, y: 0, o: 1 }, rising], [9200, { y: -3, o: 0 }]),
        hold('hat', ...beat(2140, 2600, 80, { r: -4 }, { r: 4 }), [2600, { r: 0 }], ...beat(3700, 4300, 80, { r: -5 }, { r: 5 }), [4300, { r: 0 }], [4760, { r: -6 }], [5200, { r: 0 }]),
        glide('all', ...under(1700, 0), ...out(4300, away), ...under(5900, away), ...out(7900, 0)),
        hold('all', [2110, { o: 0 }], [4310, { o: 1 }], [6310, { o: 0 }], [7910, { o: 1 }]),
        hold('eyes', [300, { y: -1 }], [600, { y: 0, sy: .2 }], [800, { sy: 1 }], [1100, { x: -1 }], [1400, { x: 0 }], [4800, { sy: .3 }], [5700, { sy: 1 }], [8500, { y: -1 }], [9300, { y: 0 }]),
        hold('left', [4560, { y: -4 }], [5700, { y: 0 }], [8300, { y: -4 }], [8800, { y: 0 }]),
        hold('right', [900, { y: -4 }], [1050, { y: -3 }], [1200, { y: -4 }], [1500, { y: 0 }], [4560, { y: -4 }], [5700, { y: 0 }]),
        hold('stars', [4480, { x: away, o: 1 }], [4700, { o: .3 }], [4900, { o: 1 }], [5100, { o: .3 }], [5300, { o: 1 }], [5600, { o: 0 }]),
      ];
    },
  },
  skate: {
    time: 8200,
    props: {
      board: { at: [-1, 7], on: 'hop', art: ['g................g', '.gggggggggggggggg.', '...yy........yy...'], origin: [8, 8.5] },
      wind: { at: [18, 2], on: 'hop', art: ['sss...', '......', '..ssss', '......', 'ss....'] },
      wind2: { at: [-8, 2], on: 'hop', art: ['...sss', '......', 'ssss..', '......', '....ss'] },
    },
    tracks: (room) => {
      const far = -Math.min(room - 4, 84);
      return [
        glide('board', [200, { x: 16, o: 0 }, rising], [700, { x: 0, o: 1 }], [7300, { x: 0, o: 1 }, falling], [7800, { x: 14, o: 0 }]),
        glide('board', [2150, { r: 0, y: 0 }, linear], [2330, { r: 14, y: -1 }, linear], [2520, { r: 0, y: 0 }], [5000, { r: 0, y: 0 }, linear], [5300, { r: 180, y: 1 }, linear], [5600, { r: 360, y: 0 }], [5610, { r: 0 }]),
        glide('top', [650, { y: 0 }, rising], [820, { y: -5 }, falling], [1000, { y: -2 }], [7200, { y: -2 }, rising], [7350, { y: -5 }, falling], [7550, { y: 0 }]),
        ...['odd', 'even'].map((part) => glide(part, [650, { y: 0 }, rising], [820, { y: -5 }, falling], [1000, { y: -2 }], [7200, { y: -2 }, rising], [7350, { y: -5 }, falling], [7550, { y: 0 }])),
        glide('all', [1100, { x: 0 }, swing], [3600, { x: far }], [4000, { x: far }, swing], [6700, { x: 0 }]),
        glide('hop', ...leap(2150, 9, 400), ...leap(4950, 10, 700)),
        glide('hop', [1000, { r: 0 }, swing], [1300, { r: -3 }], [3100, { r: -3 }, swing], [3600, { r: 4 }, swing], [3900, { r: 0 }], [4000, { r: 0 }, swing], [4300, { r: 3 }], [6200, { r: 3 }, swing], [6700, { r: -4 }, swing], [6950, { r: 0 }]),
        hold('wind', ...beat(1700, 3100, 90, { o: .8, x: 0 }, { o: .5, x: 2 }, { o: 0, x: 4 }), [3100, { o: 0 }]),
        hold('wind2', ...beat(4600, 6100, 90, { o: .8, x: 0 }, { o: .5, x: -2 }, { o: 0, x: -4 }), [6100, { o: 0 }]),
        hold('left', [1000, { y: -2 }], [2150, { y: -4 }], [2550, { y: -2 }], [4950, { y: -4 }], [5650, { y: -2 }], [6900, { y: 0 }]),
        hold('right', [1000, { y: -1 }], [2150, { y: -4 }], [2550, { y: -1 }], [4950, { y: -4 }], [5650, { y: -1 }], [6900, { y: 0 }]),
        hold('eyes', [250, { x: 1, y: 1 }], [900, { x: -1, y: 0 }], [3700, { x: 1 }], [6800, { x: 0, sy: .3 }], [7300, { sy: 1 }]),
      ];
    },
  },
  rain: {
    time: 10400,
    high: true,
    props: {
      cloud: { at: [0, -21], art: ['....ssss........', '...ssssss.sss...', '..sssssssssssss.', '.sssssssssssssss', 'ssssssssssssssss', 'ssssssssssssssss', '.dddddddddddddd.'] },
      drops1: { at: [1, -13], art: ['b....b....b...', '..............', '...b....b....b'], behind: true },
      drops2: { at: [1, -13], art: ['..b....b....b.', '..............', 'b....b....b...'], behind: true },
      splash: { at: [-3, 9], art: ['b..b..............b..b'] },
      brolly: { at: [-2, -9], on: 'top', art: ['.........yy.........', '......rrryyrrr......', '...rrrrrryyrrrrrr...', '.rrrrrrrryyrrrrrrrr.', 'rrrrrrrrryyrrrrrrrrr', 'r..rr..rr..rr..rr..r', '.........dd.........', '.........dd.........', '.........dd.........'], origin: [8, 0] },
      wet: { at: [-3, 1], art: ['b....................b', '......................', '.b..................b.', '......................', 'b....................b'] },
    },
    tracks: () => {
      const drip = (count: number): Pose[] => Array.from({ length: count }, (_, i) => ({ y: i * 1.6, o: 1 }));
      const falls = (part: string, from: number): Track => hold(part, ...beat(from, 3530, 70, ...drip(12)), ...beat(3530, 7300, 70, ...drip(4)), [7300, { o: 0, y: 0 }]);
      return [
        glide('cloud', [200, { x: 24, o: 0 }, rising], [900, { x: 8, o: 1 }, swing], [1700, { x: 0, o: 1 }], [7300, { x: 0, o: 1 }, swing], [8800, { x: -30, o: 0 }]),
        falls('drops1', 1900),
        falls('drops2', 2110),
        hold('splash', ...beat(2300, 7300, 140, { o: .9, x: 0 }, { o: 0, x: 1 }, { o: .9, x: -1 }, { o: 0, x: 0 }), [7300, { o: 0, x: 0 }]),
        hold('eyes', [700, { x: 1, y: -1 }], [1700, { x: 0, y: -1 }], [2100, { y: 0, sy: .2 }], [2400, { sy: .5, x: -1 }], [2900, { x: 1 }], [3400, { x: 0, y: -1, sy: 1 }], [4100, { y: 0 }], [4400, { x: -1 }], [5000, { x: 1 }], [5600, { x: 0, sy: .3 }], [7300, { sy: 1, y: -1 }], [8000, { x: -1 }], [8600, { x: 0, y: 0, sy: .2 }], [9300, { sy: 1 }]),
        glide('top', [2100, { y: 0 }, swing], [2400, { y: 1.5 }], [3400, { y: 1.5 }, swing], [3600, { y: 0 }]),
        shown('brolly', 3500, 8200),
        glide('brolly', [3500, { sx: .15, sy: 1 }, springy], [3850, { sx: 1, sy: 1 }], [7900, { sx: 1 }, falling], [8190, { sx: .12 }]),
        hold('right', [3400, { x: -1, y: -4 }], [8200, { x: 0, y: 0 }]),
        hold('left', [2100, { y: 1 }], [3400, { y: 0 }], [5600, { y: -1 }], [5900, { y: 0 }], [6200, { y: -1 }], [6500, { y: 0 }]),
        hold('odd', ...beat(5000, 7000, 250, { y: -1 }, { y: 0 }), [7000, { y: 0 }]),
        hold('hop', ...beat(8600, 9240, 55, { x: -1 }, { x: 1 }), [9260, { x: 0 }]),
        hold('wet', ...beat(8600, 9240, 80, { sx: .9, o: 1 }, { sx: 1.15, o: .7 }, { sx: 1.35, o: .3 }), [9240, { o: 0, sx: 1 }]),
      ];
    },
  },
  weights: {
    time: 9200,
    props: {
      bar: { at: [-6, 5], art: ['.DDbb..................bbDD.', 'DDDbb..................bbDDD', 'DDDbbssssssssssssssssssbbDDD', 'DDDbb..................bbDDD', '.DDbb..................bbDD.'], origin: [8, 7.5] },
      sweat: { at: [15, -1], art: ['.b', 'bb', 'bb'] },
      dust: { at: [-9, 8], art: ['.s................................s.', 's.s..............................s.s'] },
    },
    tracks: () => [
      glide('bar', [200, { x: 18, o: 0 }, rising], [900, { x: 0, o: 1 }], [2300, { y: 0 }, swing], [2700, { y: -1 }, falling], [2900, { y: 0 }], [3600, { y: 0 }, swing], [4200, { y: -3 }], [4900, { y: -3 }, rising], [5250, { y: -9 }], [6900, { y: -9 }, falling], [7200, { y: 0 }, rising], [7310, { y: -1.5 }, falling], [7420, { y: 0 }], [8300, { x: 0, o: 1 }, falling], [8900, { x: 16, o: 0 }]),
      hold('bar', ...beat(5400, 6800, 120, { r: -1.5 }, { r: 1.5 }), [6800, { r: 0 }]),
      hold('left', [1200, { y: 3 }], [2900, { y: 1 }], [3500, { y: 3 }], [3800, { y: 1.5 }], [4100, { y: 0 }], [5050, { y: -4 }], [6950, { y: 0 }]),
      hold('right', [1200, { y: 3 }], [2900, { y: 1 }], [3500, { y: 3 }], [3800, { y: 1.5 }], [4100, { y: 0 }], [5050, { y: -4 }], [6950, { y: 0 }], [7700, { y: -4 }], [7850, { y: -3 }], [8000, { y: -4 }], [8250, { y: 0 }]),
      glide('top', [1100, { y: 0 }, swing], [1400, { y: 1.8 }], [2300, { y: 1.8 }, swing], [2700, { y: 1 }], [3000, { y: 0 }], [3300, { y: 0 }, swing], [3600, { y: 1.8 }, swing], [4200, { y: .5 }], [4900, { y: 1.5 }, rising], [5250, { y: 0 }]),
      hold('top', ...beat(2300, 2700, 50, { x: -.4 }, { x: .4 }), [2700, { x: 0 }], ...beat(3600, 4900, 50, { x: -.4 }, { x: .4 }), [4900, { x: 0 }], ...beat(5400, 6800, 120, { x: -.5 }, { x: .5 }), [6800, { x: 0 }]),
      hold('eyes', [300, { x: 1, y: 1 }], [1000, { x: 0, y: 1 }], [2300, { y: 0, sy: .2 }], [2900, { sy: 1 }], ...blink(3100), [3600, { sy: .2 }], [4300, { sy: .5 }], [4900, { sy: .15 }], [5400, { sy: 1.4 }], [6300, { sy: .3 }], [7200, { sy: 1.5 }], [7500, { sy: 1 }], [7700, { sy: .3 }], [8400, { sy: 1 }]),
      glide('sweat', [2750, { x: 0, y: 0, o: 0 }], [2751, { o: 1 }, rising], [3000, { x: 2, y: -2 }, falling], [3400, { x: 3, y: 4, o: 0 }], [5600, { x: 0, y: 0, o: 0 }], [5601, { o: 1 }, rising], [5850, { x: 2, y: -2 }, falling], [6250, { x: 3, y: 4, o: 0 }]),
      hold('dust', [7200, { o: 1, sx: .9 }], [7300, { o: .7, sx: 1 }], [7420, { o: .4, sx: 1.08 }], [7560, { o: 0, sx: 1 }]),
      glide('hop', ...leap(7200, 2, 200)),
    ],
  },
  garden: {
    time: 11000,
    props: {
      pot: { at: [-14, 7], art: ['RRRRRRR', '.rrrrr.', '.rrrrr.'], origin: [-10.5, 10] },
      sprout: { at: [-12, 5], art: ['g.g', '.g.'], origin: [-10.5, 7] },
      stem: { at: [-13, 1], art: ['..g..', '..g.g', 'g.gg.', '.gg..', '..g..', '..g..'], origin: [-10.5, 7] },
      bloom: { at: [-14, -5], art: ['..mmm..', '.mmmmm.', 'mmyyymm', 'mmyyymm', '.mmmmm.', '..mmm..'], origin: [-10.5, 1] },
      can: { at: [-7, 1], art: ['..bbb..', '.b...b.', 'b.bbbbb', 'bbbbbbb', '..bbbbb', '..bbbbb'], origin: [-1, 5] },
      water: { at: [-10, 3], art: ['b.b', '...', '.b.', 'b..'] },
      heart: { at: [-3, -9], art: ['.rr.rr.', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'], origin: [0.5, -5] },
    },
    tracks: () => [
      shown('pot', 200, 10600),
      glide('pot', [200, { y: 4, sy: .2 }, springy], [550, { y: 0, sy: 1 }], [10250, { y: 0, sy: 1 }, falling], [10590, { y: 4, sy: .1 }]),
      shown('can', 1000, 5400),
      glide('can', [1000, { y: 6, r: 0 }, rising], [1300, { y: 0 }], [1700, { r: 0 }, swing], [2000, { r: -32 }], [4600, { r: -32 }, swing], [4900, { r: 0, y: 0 }], [5100, { y: 0 }, falling], [5390, { y: 6 }]),
      hold('water', ...beat(2050, 4600, 90, { o: 1, y: 0 }, { o: 1, y: 1 }, { o: 1, y: 2 }), [4600, { o: 0, y: 0 }]),
      hold('left', [1000, { y: 1 }], [1300, { y: 0 }], [5400, { y: 1 }], [5700, { y: 0 }], [7300, { y: -4 }], [8900, { y: 0 }]),
      hold('right', [7300, { y: -4 }], [8900, { y: 0 }]),
      shown('sprout', 3000, 4300),
      glide('sprout', [3000, { sx: .3, sy: .1 }, springy], [3300, { sx: 1, sy: 1 }]),
      shown('stem', 4300, 10250),
      glide('stem', [4300, { sy: .35 }, springy], [4900, { sy: 1 }], [9700, { sy: 1 }, falling], [10250, { sy: .1 }]),
      shown('bloom', 6300, 9800),
      glide('bloom', [6300, { sx: .15, sy: .15 }, springy], [6900, { sx: 1, sy: 1 }], [9500, { sx: 1, sy: 1 }, falling], [9790, { sx: .1, sy: .1 }]),
      glide('bloom', [7000, { r: 0 }, swing], [7500, { r: 7 }, swing], [8100, { r: -7 }, swing], [8700, { r: 5 }, swing], [9200, { r: 0 }]),
      hold('eyes', [400, { x: -1, y: 1 }], [2100, { x: -1, y: 0 }], [3000, { y: 1, sy: 1.3 }], [3600, { sy: 1 }], [5000, { y: 0 }], ...blink(5600), [6300, { y: -1, sy: 1.4 }], [7300, { x: 0, y: 0, sy: .3 }], [8900, { x: -1, sy: 1 }], [10600, { x: 0 }]),
      glide('hop', ...leap(7300, 5, 320), ...leap(7620, 5, 320), ...leap(7940, 3, 260)),
      shown('heart', 7500, 9000),
      glide('heart', [7500, { sx: .2, sy: .2, y: 3 }, springy], [7800, { sx: 1, sy: 1, y: 1 }, linear], [8999, { y: -1 }]),
      glide('top', [5000, { y: 0 }, swing], [5300, { y: 1 }], [6200, { y: 1 }, swing], [6350, { y: 0 }]),
    ],
  },
  plane: {
    time: 8600,
    high: true,
    props: {
      plane: { at: [-8, 1], art: ['........w', '......www', '....wwwww', 'wwwwwwwww', '..sssssss', '.....sss.'], origin: [-4, 4] },
      ouch: { at: [4, -5], art: ['y..y..y.', '.y.y.y..'] },
    },
    tracks: (room) => {
      const wide = Math.min(room - 12, 44);
      return [
        shown('plane', 300, 7700),
        glide('plane', [300, { x: 2, y: 3 }, springy], [600, { x: 2, y: 0 }], [1200, { x: 2, y: 0, r: 0 }, swing], [1500, { x: 5, y: -2, r: 12 }], [1800, { x: 5, y: -2, r: 12 }, linear], [1900, { x: 0, y: -2, r: 6 }], ...along(1900, 5200, (p) => {
          const angle = p * Math.PI * 2;
          return { x: -(wide / 2) * (1 - Math.cos(angle)) + 34 * p * p, y: -2 - 19 * p - 9 * Math.sin(angle) * (1 - p), r: 6 + 354 * p * p * (3 - 2 * p) };
        }), [5200, { x: 34, y: -21, r: 360 }, swing], [5700, { x: 24, y: -17, r: 350 }, falling], [6150, { x: 13, y: -7, r: 338 }, rising], [6400, { x: 7, y: -11, r: 300 }, falling], [6900, { x: -3, y: 4, r: 275 }], [7300, { r: 275, x: -3, y: 4 }, falling], [7690, { y: 9 }]),
        hold('left', [300, { y: 1 }], [600, { y: 0 }], [1500, { x: 1, y: -2 }], [1850, { x: 0, y: -2 }], [2300, { x: 0, y: 0 }], [6150, { y: -4 }], [6900, { y: 0 }]),
        hold('right', [6150, { y: -4 }], [6900, { y: 0 }]),
        hold('eyes', [500, { x: -1 }], [1500, { sy: .5 }], [1850, { sy: 1 }], [2700, { x: -1, y: -1 }], [4200, { x: 0, y: -1 }], [4700, { x: 1, y: -1 }], [6150, { x: 0, y: 0, sy: .15 }], [6700, { sy: 1, x: -1, y: 1 }], [7600, { x: 0, y: 0 }], ...blink(7800)),
        glide('hop', ...squash(6150)),
        shown('ouch', 6150, 6650),
      ];
    },
  },
  duck: {
    time: 10_000,
    props: {
      duck: { at: [-14, 5], art: ['..yyy..', '..ykyoo', 'y.yyyoo', 'yyyyyy.', '.yyyyy.'] },
      talk: { at: [-9, -9], art: ['.wwwwwwwww.', 'wwwwwwwwwww', 'wwkwwkwwkww', 'wwwwwwwwwww', '.wwwwwwwww.', '.......ww..'], origin: [-1, -3] },
      bulb: { at: [5, -10], art: ['.yyyy.', 'yywyyy', 'yyyyyy', '.yyyy.', '..dd..', '..dd..'] },
    },
    tracks: () => [
      glide('duck', [200, { x: -6, o: 0 }, rising], [700, { x: 0, o: 1 }], [5200, { y: 0 }, rising], [5320, { y: -1.5 }, falling], [5440, { y: 0 }], [7000, { y: 0 }, rising], [7150, { y: -2 }, falling], [7300, { y: 0 }], [9100, { x: 0, o: 1 }, falling], [9600, { x: -6, o: 0 }]),
      shown('talk', 1300, 4700),
      glide('talk', [1300, { sx: .2, sy: .2 }, springy], [1550, { sx: 1, sy: 1 }], [2500, { sx: 1, sy: 1 }, swing], [2600, { sx: .85, sy: .85 }, springy], [2800, { sx: 1, sy: 1 }], [3600, { sx: 1, sy: 1 }, swing], [3700, { sx: .85, sy: .85 }, springy], [3900, { sx: 1, sy: 1 }]),
      hold('eyes', [400, { x: -1, y: 1 }], [1300, { y: 0 }], ...blink(2200), ...blink(3400), [4800, { y: 1 }], [5700, { x: 0, y: -1 }], [6000, { x: 1 }], [6400, { x: 0, y: -1, sy: 1.5 }], [7000, { y: 0, sy: .3 }], [8300, { x: -1, sy: 1 }], ...blink(8700), [9600, { x: 0 }]),
      hold('left', ...beat(1500, 4600, 260, { y: -2 }, { y: 0 }, { y: -3 }, { y: -1 }), [4600, { y: 0 }], [6400, { y: -4 }], [8000, { y: 0 }]),
      hold('right', ...beat(2000, 4600, 520, { y: -1 }, { y: 0 }), [4600, { y: 0 }], [5700, { x: -1, y: 1 }], [6400, { x: 0, y: -4 }], [8000, { y: 0 }]),
      hold('top', ...beat(1500, 4600, 260, { y: .5 }, { y: 0 }), [4600, { y: 0 }]),
      hold('bulb', [6400, { o: 1 }], [6500, { o: .2 }], [6600, { o: 1 }], [6700, { o: .2 }], [6800, { o: 1 }], [8200, { o: 0 }]),
      glide('hop', ...leap(6900, 4, 300), ...leap(7250, 4, 300)),
    ],
  },
  gum: {
    time: 8600,
    props: {
      bubble: { at: [3, 1], on: 'top', art: ['...mmmm...', '.mmmmmmmm.', '.mwwmmmmm.', 'mmwmmmmmmm', 'mmmmmmmmmm', 'mmmmmmmmmm', '.mmmmmmmm.', '.mmmmmmmm.', '...mmmm...'], origin: [8, 5.5] },
      splat: { at: [3, 1], on: 'top', art: ['..m...mm..', '.mmmmmmmm.', 'mmmmmmmmm.', '.mmmmmmmmm', '..mm.mmm..', '..m...m...'], origin: [8, 1] },
      burst: { at: [-1, -4], art: ['m.......m........m', '..................', '...m..........m...', '..................', '..................', 'm................m', '..................', '..m............m..'] },
    },
    tracks: () => [
      hold('top', ...beat(300, 1500, 150, { y: .5 }, { y: 0 }), [1500, { y: 0 }], ...beat(5900, 6700, 70, { x: -1 }, { x: 1 }), [6700, { x: 0 }], ...beat(7200, 7800, 150, { y: .5 }, { y: 0 }), [7800, { y: 0 }]),
      shown('bubble', 1600, 4900),
      glide('bubble', [1600, { sx: .1, sy: .1 }, swing], [2200, { sx: .4, sy: .4 }, swing], [2500, { sx: .3, sy: .3 }, swing], [3200, { sx: .75, sy: .75 }, swing], [3500, { sx: .62, sy: .62 }, swing], [4300, { sx: 1.15, sy: 1.15 }, linear], [4899, { sx: 1.32, sy: 1.32 }]),
      shown('burst', 4900, 5150),
      glide('burst', [4900, { sx: .7, sy: .7 }, rising], [5149, { sx: 1.15, sy: 1.15 }]),
      glide('splat', [4899, { o: 0, sy: 1 }], [4900, { o: 1 }], [5700, { sy: 1 }, swing], [6500, { o: 1, sy: 1.25 }, linear], [6800, { o: 0 }]),
      hold('eyes', [600, { x: -1 }], [1100, { x: 1 }], [1600, { x: 0 }], [3300, { y: 1 }], [4300, { y: 0, sy: 1.5 }], [4900, { sy: .15 }], [6800, { sy: 1 }], ...blink(7000), [7300, { x: 1 }], [8000, { x: 0 }]),
      hold('left', [4300, { y: -2 }], [4900, { y: -4 }], [5150, { y: 0 }]),
      hold('right', [4300, { y: -2 }], [4900, { y: -4 }], [5150, { y: 0 }]),
      glide('hop', ...squash(4900, .2)),
    ],
  },
  fishing: {
    time: 11_600,
    props: {
      rod: { at: [-10, -5], on: 'top', art: ['n..........', '.n.........', '..n........', '...n.......', '....n......', '.....n.....', '......n....', '.......nn..', '.........DD', '..........D'], origin: [1, 5] },
      line: { at: [-10, -4], art: Array<string>(13).fill('s'), origin: [-9.5, -4] },
      float: { at: [-11, 7], art: ['.r.', 'rrr', 'www'] },
      fish: { at: [-15, 5], art: ['B...bbb..', 'BB.bbbkb.', 'BBBbbbbbb', 'BB.bbbbb.', 'B...bbb..'], origin: [-10.5, 7.5] },
      drops: { at: [-17, 4], art: ['..b........b..', '..............', 'b...b....b...b', '..............', '.b..........b.'], origin: [-10, 10] },
    },
    tracks: () => [
      shown('rod', 200, 10_900),
      glide('rod', [200, { r: 50 }, rising], [600, { r: 40 }, falling], [900, { r: -6 }, swing], [1100, { r: 0 }], [4600, { r: 0 }], [4700, { r: -9 }, swing], [5000, { r: -4 }, swing], [5300, { r: -11 }, swing], [5600, { r: -5 }, swing], [5900, { r: -12 }, rising], [6150, { r: 18 }, swing], [6500, { r: 6 }], [10_500, { r: 6 }, falling], [10_890, { r: 60 }]),
      shown('line', 1000, 6000),
      glide('line', [1000, { sy: .1 }, falling], [1250, { sy: 1 }]),
      shown('float', 1250, 6000),
      hold('float', ...beat(1250, 4600, 400, { y: 0 }, { y: .6 }), ...beat(4600, 5950, 130, { y: 2.2 }, { y: 1.2 }), [5950, { y: 0 }]),
      hold('eyes', [900, { x: -1, y: 1 }], ...blink(2000), [2800, { x: 0, y: 0, sy: .5 }], [4600, { x: -1, y: 1, sy: 1.5 }], [4900, { sy: .3 }], [6000, { y: -1, sy: 1.4 }], [6900, { y: 1, sy: 1 }], [8200, { sy: .3 }], [9200, { sy: 1 }], [10_600, { x: 0, y: 0 }]),
      hold('top', ...beat(4900, 5900, 60, { x: .5 }, { x: 0 }), [5900, { x: 1 }], [6200, { x: 0 }]),
      shown('fish', 5980, 9900),
      glide('fish', [5980, { x: 0, y: 7, r: -60 }, rising], [6400, { x: -1, y: -9, r: -20 }, falling], [6850, { x: -3, y: 0, r: 0 }, rising], [7000, { y: -4, r: 12 }, falling], [7200, { y: 0, r: 0 }, rising], [7400, { y: -3, r: -12 }, falling], [7600, { y: 0, r: 0 }], [8900, { x: -3, y: 0, r: 0 }, rising], [9250, { x: -6, y: -7, r: -10 }, falling], [9650, { x: -8, y: 8, r: 60 }]),
      glide('drops', [5980, { sx: .6, sy: .6, y: 2, x: 0, o: 0 }], [5981, { o: 1 }, rising], [6400, { sx: 1.1, sy: 1.1, y: 0, o: 0 }], [9500, { x: -7, sx: .6, sy: .6, y: 2, o: 0 }], [9501, { o: 1 }, rising], [9900, { sx: 1.1, sy: 1.1, y: 0, o: 0 }]),
      hold('right', [6000, { y: -4 }], [6900, { y: 0 }], [8200, { y: -4 }], [8350, { y: -2 }], [8500, { y: -4 }], [8650, { y: -2 }], [8800, { y: 0 }], [9300, { y: -4 }], [9450, { y: -2 }], [9600, { y: -4 }], [9900, { y: 0 }]),
      glide('hop', ...leap(8200, 3, 280)),
    ],
  },
  paint: {
    time: 11_400,
    props: {
      easel: { at: [-16, -1], art: ['nnnnnnnnnn', 'nwwwwwwwwn', 'nwwwwwwwwn', 'nwwwwwwwwn', 'nwwwwwwwwn', 'nwwwwwwwwn', 'nwwwwwwwwn', 'nnnnnnnnnn', '..n....n..', '.n......n.', 'n........n'] },
      sky: { at: [-15, 0], art: ['bbbbbbbb', 'bbbbbbbb', 'bbbbbbbb', 'bbbbbbbb', 'bbbbbbbb', 'gggggggg'], origin: [-15, 0] },
      self: { at: [-15, 1], art: ['.aaaaaa.', '.aaaaaa.', 'aaaaaaaa', '.aaaaaa.', '.a.aa.a.'], origin: [-11, 6] },
      look: { at: [-15, 2], art: ['..k..k..'], origin: [-11, 2.5] },
      brush: { at: [-4, 4], on: 'top', art: ['mmnnn'], origin: [0, 4.5] },
      surprise: { at: [16, -5], art: ['yy', 'yy', 'yy', '..', 'yy'] },
    },
    tracks: () => [
      glide('easel', [200, { x: -5, o: 0 }, rising], [700, { x: 0, o: 1 }], [10_500, { x: 0, o: 1 }], [10_900, { x: 0, o: 0 }]),
      hold('sky', [1500, { o: 1, sx: .125 }], ...[2, 3, 4, 5, 6, 7, 8].map((n): Key => [1500 + n * 170, { sx: n / 8 }]), [10_650, { o: 0, sx: 1 }]),
      hold('self', [3500, { o: 1, sy: .2 }], [3750, { sy: .4 }], [4000, { sy: .6 }], [4250, { sy: .8 }], [4500, { sy: 1 }], [10_650, { o: 0 }]),
      hold('look', [5400, { o: 1 }], [8000, { sy: .3 }], [8150, { sy: 1 }], [8300, { sy: .3 }], [8450, { sy: 1 }], [10_650, { o: 0 }]),
      shown('brush', 900, 6300),
      hold('brush', ...beat(1500, 2860, 110, { x: -2, y: -2 }, { x: -2, y: 1 }), ...beat(3400, 4700, 130, { x: -2, y: 1 }, { x: -1, y: 0 }, { x: -2, y: -2 }), [4700, { x: 0, y: 0 }], [5300, { x: -2, y: -1 }], [5500, { x: 0 }], [5700, { x: -2 }], [5900, { x: 0, y: 0 }]),
      hold('left', ...beat(1500, 2860, 110, { y: -1.5 }, { y: 1 }), ...beat(3400, 4700, 130, { y: 1 }, { y: 0 }, { y: -1.5 }), [4700, { y: 0 }], [6500, { y: -3 }], [7000, { y: 0 }], [8450, { y: -4 }], [9100, { y: 0 }], [9500, { y: -4 }], [9650, { y: -2 }], [9800, { y: -4 }], [10_000, { y: 0 }]),
      hold('right', [6700, { x: -1, y: 1 }], [7700, { x: 0, y: 0 }], [8450, { y: -4 }], [9100, { y: 0 }]),
      hold('eyes', [500, { x: -1 }], [1500, { sy: .7 }], [3000, { x: 0, y: -1, sy: 1 }], [3400, { x: -1, y: 0, sy: .7 }], [4800, { sy: 1 }], ...blink(5000), [5300, { sy: .5 }], [6300, { sy: 1 }], ...blink(6900), [8450, { x: -1, sy: 1.7 }], [9200, { sy: 1 }], ...blink(9300), [10_700, { x: 0 }]),
      glide('hop', ...leap(8450, 6, 340)),
      glide('hop', ...squash(8790)),
      shown('surprise', 8450, 9150),
    ],
  },
  snow: {
    time: 11_800,
    props: {
      flakes1: { at: [-26, -9], art: ['s.......s........s......s.....s.....s......s', '............................................', '....s........s.......s.....s......s.....s...'] },
      flakes2: { at: [-26, -9], art: ['...s......s....s......s......s.....s....s...', '............................................', '.s.....s.......s....s.....s......s.......s..'] },
      scarf: { at: [2, 5], on: 'top', art: ['bbbbbbbbbbbb', '.Bb.........', '.bB.........'] },
      base: { at: [-17, 5], art: ['.wwwwwww.', 'wwwwswwww', 'wwwwwwwww', 'wwwwswwww', '.wwwwwww.'] },
      head: { at: [-16, 1], art: ['.wwwww.', 'wwkwkww', 'wwwooww', '.wwwww.'] },
      topper: { at: [-16, -3], art: ['..BBB..', '..BBB..', '..yyy..', '.BBBBB.'] },
      ball: { at: [-3, 3], art: ['.ww.', 'wwww', 'wwww', '.ww.'], origin: [-1, 5] },
    },
    tracks: () => {
      const falls = (part: string, from: number): Track => hold(part, ...beat(from, 10_300, 260, ...Array.from({ length: 9 }, (_, i): Pose => ({ y: i * 2, x: i % 2, o: i > 6 ? .4 : .9 }))), [10_300, { o: 0, x: 0, y: 0 }]);
      return [
        falls('flakes1', 300),
        falls('flakes2', 1470),
        glide('scarf', [500, { y: -3, o: 0 }, falling], [800, { y: 0, o: 1 }], [11_000, { o: 1 }], [11_300, { o: 0 }]),
        glide('base', [1500, { sx: .2, sy: .1, o: 0 }], [1501, { o: 1 }, swing], [2300, { sx: .5, sy: .4 }, swing], [3300, { sx: 1, sy: 1 }], [10_200, { sx: 1, sy: 1, o: 1 }, falling], [11_000, { sx: 1.2, sy: .1, o: 0 }]),
        glide('ball', [3500, { sx: .2, sy: .2, o: 0 }], [3501, { o: 1 }, springy], [4000, { sx: 1, sy: 1, x: 0, y: 0 }], [4300, { x: 0, y: 0 }, rising], [4550, { x: -6, y: -7 }, falling], [4799, { x: -11.5, y: -2, sx: 1.3, o: 1 }], [4800, { o: 0 }]),
        glide('head', [4799, { o: 0, sy: .7 }], [4800, { o: 1 }, springy], [5050, { sy: 1 }], [10_200, { y: 0, o: 1 }, falling], [10_900, { y: 6, o: 0 }]),
        hold('head', ...beat(7600, 8800, 200, { r: -5 }, { r: 5 }), [8800, { r: 0 }]),
        glide('topper', [5800, { x: 14, y: 2, r: 60, o: 0 }], [5801, { o: 1 }, rising], [6150, { x: 7, y: -4, r: 20 }, falling], [6450, { x: 0, y: 0, r: 0 }], [10_200, { y: 0, o: 1 }, falling], [10_900, { y: 9, o: 0 }]),
        hold('topper', ...beat(7600, 8800, 200, { x: -.5 }, { x: .5 }), [8800, { x: 0 }]),
        hold('eyes', [500, { y: -1 }], [1500, { x: -1, y: 1 }], [3500, { y: 0 }], [4350, { y: -1 }], [4900, { y: 0 }], ...blink(5300), [6000, { y: -1 }], [6500, { y: 0 }], [7600, { sy: .3 }], [8900, { sy: 1 }], [10_300, { y: 1 }], [11_200, { x: 0, y: 0 }]),
        hold('left', ...beat(1500, 3300, 200, { y: 1.5 }, { y: .5 }), [3300, { y: 0 }], [4300, { y: -4 }], [4700, { y: 0 }], [5800, { y: -4 }], [6300, { y: 0 }], ...beat(7600, 8800, 200, { y: -4 }, { y: -2 }), [8800, { y: 0 }]),
        hold('right', ...beat(7600, 8800, 200, { y: -2 }, { y: -4 }), [8800, { y: 0 }]),
        hold('top', ...beat(9100, 9900, 60, { x: -.4 }, { x: .4 }), [9900, { x: 0 }]),
      ];
    },
  },
  guitar: {
    time: 9800,
    props: {
      guitar: { at: [-5, 3], on: 'top', art: ['...........RRR..', 'DD........RRRRR.', 'DnnnnnnnnnnnkRRR', 'DD........RRRRR.', '...........RRR..'], origin: [7, 6] },
      note1: { at: [-9, -4], art: note },
      note2: { at: [17, -3], art: note },
      note3: { at: [-10, -3], art: note },
      note4: { at: [18, -4], art: note },
    },
    tracks: () => [
      glide('guitar', [200, { y: 5, r: 0, o: 0 }, springy], [600, { y: 1, r: 10, o: 1 }], [9000, { y: 1, r: 10, o: 1 }, falling], [9400, { y: 5, r: 0, o: 0 }]),
      hold('right', [600, { x: -3, y: 1 }], ...beat(1000, 3400, 200, { y: 2.5 }, { y: .5 }), [3400, { y: 1 }], ...beat(3900, 6900, 100, { y: 2.5 }, { y: .5 }), [6900, { x: 0, y: -4 }], [8200, { x: 0, y: 0 }]),
      hold('left', [600, { y: 0 }], ...beat(1000, 3400, 400, { y: -1 }, { y: 0 }), [3400, { y: 0 }], ...beat(3900, 6900, 200, { y: -1.5 }, { y: 0 }, { y: -1 }), [6900, { y: 0 }]),
      hold('top', ...beat(1000, 3400, 200, { x: -.5, y: .5 }, { x: -.5, y: 0 }, { x: .5, y: .5 }, { x: .5, y: 0 }), [3400, { x: 0, y: 0 }], ...beat(3900, 6900, 100, { y: 1.2 }, { y: 0 }), [6900, { y: 0 }]),
      hold('odd', ...beat(3900, 6900, 200, { y: -1 }, { y: 0 }), [6900, { y: 0 }]),
      hold('eyes', [500, { x: -1, y: 1 }], [1000, { x: 0, y: 0, sy: .3 }], [3400, { sy: 1 }], [3900, { sy: .15 }], [6900, { sy: 1.4 }], [7300, { sy: .3 }], [8300, { sy: 1 }]),
      glide('hop', ...leap(6700, 8, 460)),
      glide('hop', ...squash(7160)),
      ...[['note1', 1200, -1], ['note2', 2300, 1], ['note3', 4100, -1], ['note4', 5000, 1]].map(([part, at, side]) => glide(String(part), [Number(at), { x: 0, y: 4, o: 0 }, linear], [Number(at) + 250, { x: Number(side), y: 2, o: 1 }, swing], [Number(at) + 800, { x: Number(side) * 3, y: 0 }, swing], [Number(at) + 1400, { x: Number(side), y: -3 }, swing], [Number(at) + 1800, { x: Number(side) * 3, y: -5, o: 0 }])),
    ],
  },
  ghost: {
    time: 10_600,
    props: {
      ghost: { at: [-15, 0], art: ['..wwwww..', '.wwwwwww.', '.wwkwkww.', 'wwwkwkwww', 'wwwwwwwww', 'wwwwwwwww', 'wwwwwwwww', 'wwwwwwwww', 'w.ww.ww.w'] },
      blush: { at: [-15, 0], art: ['.........', '.........', '.........', '.........', '..mm.mm..'] },
      start: { at: [16, -5], art: ['yy', 'yy', 'yy', '..', 'yy'] },
    },
    tracks: () => {
      const drift = (from: number, to: number): Key[] => along(from, to, (p) => ({ y: Math.sin((p * (to - from) * Math.PI) / 600) * .9 }));
      return [
        glide('ghost', [700, { x: -3, y: 11, o: 0 }], [701, { o: .95 }, rising], [1100, { y: 6 }], [1800, { y: 6 }, falling], [2000, { y: 11 }], [2500, { x: 2, y: 11 }, rising], [3000, { x: 2, y: 0 }], ...drift(3000, 3600), [3600, { x: 2, y: 0 }, springy], [3800, { x: 4, y: -2, sx: 1.12, sy: 1.12 }], [4200, { x: 4, y: -2, sx: 1.12, sy: 1.12 }, falling], [4500, { x: 0, y: 11, sx: 1, sy: 1 }], [5500, { y: 11 }, rising], [5900, { y: 6 }], [6500, { y: 6 }, rising], [6900, { y: 0 }], ...drift(6900, 9300), [9300, { y: 0 }, falling], [9900, { y: 11, o: .95 }], [9901, { o: 0 }]),
        glide('blush', [7000, { o: 0 }], [7300, { o: 1 }], [9200, { o: 1 }], [9300, { o: 0 }]),
        hold('eyes', [400, { x: 1 }], [1300, { x: -1 }], [1900, { x: 1 }], ...blink(2300), [3000, { x: 1 }], [3650, { x: -1, sy: 1.7 }], [4600, { sy: 1 }], [5000, { y: 1 }], [5900, { y: 0 }], ...blink(6300), [7100, { sy: .3 }], [8600, { sy: 1 }], [10_000, { x: 0 }]),
        glide('hop', ...leap(3700, 8, 380)),
        glide('hop', ...squash(4080)),
        shown('start', 3700, 4500),
        hold('left', [3700, { y: -4 }], [4300, { y: 0 }], ...beat(7100, 8500, 160, { y: -4 }, { y: -2 }), [8500, { y: 0 }], [9400, { y: -4 }], [9600, { y: -2 }], [9800, { y: -4 }], [10_000, { y: 0 }]),
        hold('right', [3700, { y: -4 }], [4300, { y: 0 }]),
        hold('top', ...beat(4300, 5000, 60, { x: -.4 }, { x: .4 }), [5000, { x: 0 }]),
      ];
    },
  },
  butterfly: {
    time: 10_800,
    props: { wings: { at: [4, -5], art: ['ppp...ppp', 'pyppkppyp', '.pppkppp.', '..PPkPP..', '..PP.PP..'], origin: [8.5, -2.5] } },
    tracks: (room) => {
      const wide = Math.min(room - 10, 40);
      const flap = (from: number, to: number, period: number): Key[] => beat(from, to, period, { sx: 1 }, { sx: .6 }, { sx: .25 }, { sx: .6 });
      return [
        glide('wings', [199, { x: -wide, y: 6, o: 0 }], [500, { o: 1 }, linear], ...along(500, 4600, (p) => ({ x: -wide * (1 - p) ** 1.4 + Math.sin(p * 9) * 5 * (1 - p), y: 5 * (1 - p) * Math.cos(p * 14) - 1 * p })), [4600, { x: 0, y: -1 }, swing], [5000, { x: 0, y: 0 }], [7800, { x: 0, y: 0, o: 1 }, linear], ...along(7800, 10_000, (p) => ({ x: -34 * p * p + Math.sin(p * 10) * 3 * p, y: -3 * Math.sin(p * 9) * (1 - p) - 2 * p })), [10_000, { x: -34 + Math.sin(10) * 3, y: -2 }, linear], [10_400, { x: -40, y: -3, o: 0 }]),
        hold('wings', ...flap(200, 5000, 60), ...flap(5000, 7800, 260), ...flap(7800, 10_400, 60), [10_400, { sx: 1 }]),
        hold('eyes', [600, { x: -1 }], [1900, { y: -1 }], [2700, { y: 0 }], [3400, { y: -1 }], [4300, { x: 0, y: -1 }], [5600, { sy: .4 }], [7700, { sy: 1 }], [8300, { x: -1 }], [9700, { y: 0 }], ...blink(9900), [10_400, { x: 0 }]),
        hold('left', [2400, { y: -2 }], [3100, { y: -4 }], [4200, { y: 0 }], [8600, { y: -4 }], [8800, { y: -2 }], [9000, { y: -4 }], [9200, { y: -2 }], [9400, { y: 0 }]),
        glide('top', [5100, { sy: 1 }, swing], [5900, { sy: 1.04 }, swing], [6700, { sy: 1 }, swing], [7500, { sy: 1.04 }, swing], [7800, { sy: 1 }]),
        glide('hop', ...leap(3100, 3, 260)),
      ];
    },
  },
  balloon: {
    time: 9800,
    high: true,
    props: {
      balloon: { at: [-3, -18], on: 'hop', art: ['..rrrr..', '.rrrrrr.', 'rrwwrrrr', 'rrwrrrrr', 'rrrrrrrr', 'rrrrrrrr', '.rrrrrr.', '..rrrr..', '...RR...', '...d....', '....d...', '....d...', '...d....', '...d....', '....d...', '....d...', '....d...', '....d...'], origin: [1, 1] },
      burst: { at: [-7, -20], on: 'hop', art: ['r.......r.......r', '.................', '...rr.......rr...', '.................', 'r...............r', '.................', '...rr.......rr...', '.................', 'r.......r.......r'] },
      dizzy: { at: [1, -4], on: 'top', art: ['.y....y.....y.', 'yyy..........y'], origin: [8, -3] },
    },
    tracks: () => [
      glide('balloon', [200, { x: -26, y: 2, o: 0 }, linear], [600, { x: -20, y: 0, o: 1 }, swing], [1700, { x: 0, y: 0 }], [5300, { o: 1 }], [5301, { o: 0 }]),
      glide('balloon', [2100, { r: 0 }, swing], [3000, { r: 6 }, swing], [3900, { r: -6 }, swing], [4800, { r: 4 }, swing], [5300, { r: 0 }]),
      shown('burst', 5300, 5550),
      glide('all', [2100, { y: 0 }, swing], [5200, { y: -27 }], [5750, { y: -27 }, falling], [6200, { y: 0 }]),
      glide('all', [2100, { x: 0 }, swing], [3300, { x: -9 }, swing], [4400, { x: 4 }, swing], [5200, { x: 0 }]),
      glide('hop', ...squash(6200, .5)),
      hold('left', [1400, { y: -4 }], [6200, { y: 1 }], [7800, { y: 0 }]),
      hold('right', [3200, { y: -4 }], [3350, { y: -2 }], [3500, { y: -4 }], [3650, { y: -2 }], [3800, { y: 0 }], ...beat(5750, 6200, 60, { y: -4 }, { y: -1 }), [6200, { y: 1 }], [7800, { y: 0 }]),
      hold('odd', ...beat(2200, 5200, 240, { y: -1 }, { y: 0 }), [5200, { y: 0 }], ...beat(5750, 6200, 60, { y: -1 }, { y: 0 }), [6200, { y: 0 }]),
      hold('even', ...beat(2200, 5200, 240, { y: 0 }, { y: -1 }), [5200, { y: 0 }], ...beat(5750, 6200, 60, { y: 0 }, { y: -1 }), [6200, { y: 0 }]),
      hold('eyes', [500, { x: -1, y: -1 }], [1700, { x: 0 }], [2300, { y: 1, sy: 1.3 }], [3000, { y: 0, sy: 1 }], [3200, { x: 1 }], [4000, { x: 0 }], ...blink(4500), [5300, { y: -1, sy: 1.6 }], [5550, { y: 1 }], [6200, { y: 0, sy: .15 }], [7900, { sy: 1 }], ...blink(8200), [8600, { y: -1 }], [9300, { y: 0 }]),
      hold('dizzy', ...beat(6500, 7800, 130, { o: 1, sx: 1 }, { o: 1, sx: .5 }, { o: 1, sx: -.5 }, { o: 1, sx: -1 }), [7800, { o: 0, sx: 1 }]),
      hold('top', ...beat(6500, 7800, 260, { x: -.7 }, { x: .7 }), [7800, { x: 0 }]),
    ],
  },
  rocket: {
    time: 10_600,
    high: true,
    props: {
      flame: { at: [-15, 10], art: ['yyyyy', 'yywyy', 'oyyyo', '.ooo.', '.oro.', '..r..'], origin: [-12.5, 10] },
      rocket: { at: [-17, -3], art: ['....r....', '...rrr...', '..rrrrr..', '..wwwww..', '..wwbww..', '..wbbbw..', '..wwbww..', '..wwwww..', '..wwwww..', '.rwwrwwr.', 'rrwwrwwrr', 'rrwwrwwrr', 'r..DDD..r'] },
      three: { at: [6, -8], art: ['yyyy', '...y', '.yyy', '...y', 'yyyy'] },
      two: { at: [6, -8], art: ['yyyy', '...y', 'yyyy', 'y...', 'yyyy'] },
      one: { at: [6, -8], art: ['.yy.', 'yyy.', '.yy.', '.yy.', 'yyyy'] },
      cloud1: { at: [-22, 7], art: puff },
      cloud2: { at: [-8, 7], art: puff },
      star: { at: [-13, -66], art: ['.y.', 'yyy', '.y.'] },
    },
    tracks: () => {
      const lift: Key[] = [[4900, { y: 0 }, 'cubic-bezier(.7,0,.9,.5)'], [7200, { y: -58 }]];
      return [
        glide('rocket', [200, { x: -6, o: 0 }, rising], [800, { x: 0, o: 1 }], ...lift, [7201, { o: 0 }]),
        hold('rocket', ...beat(4300, 5300, 50, { r: -1 }, { r: 1 }), [5300, { r: 0 }]),
        glide('flame', [4300, { y: -3, o: 0 }], [4301, { o: 1 }], [4899, { y: -2 }], [4900, { y: 0 }, 'cubic-bezier(.7,0,.9,.5)'], [7200, { y: -58, o: 1 }], [7201, { o: 0 }]),
        hold('flame', ...beat(4300, 7200, 70, { sy: 1 }, { sy: .6 }, { sy: 1.2 }, { sy: .8 }), [7200, { sy: 1 }]),
        ...['three', 'two', 'one'].flatMap((part, i) => [shown(part, 1500 + i * 850, 2150 + i * 850), glide(part, [1500 + i * 850, { sx: 1.6, sy: 1.6 }, rising], [1750 + i * 850, { sx: 1, sy: 1 }])]),
        ...['cloud1', 'cloud2'].map((part, i) => glide(part, [4350, { x: i ? -2 : 2, sx: .4, sy: .4, o: 0 }, rising], [4900, { x: 0, sx: 1.3, sy: 1.3, o: .95 }, rising], [5700, { x: i ? 3 : -3, sx: 1.8, sy: 1.8, o: .8 }, linear], [7000, { x: i ? 5 : -5, sx: 2.1, sy: 2.1, o: 0 }])),
        hold('star', [7300, { o: 1, sx: .5, sy: .5 }], [7420, { sx: 1.3, sy: 1.3 }], [7600, { sx: 1, sy: 1 }], [7800, { o: .3 }], [8000, { o: 1 }], [8200, { o: .3 }], [8400, { o: 1 }], [8700, { o: 0 }]),
        hold('eyes', [500, { x: -1 }], ...blink(1200), [4300, { sy: 1.5 }], [4900, { sy: .3 }], [5500, { sy: 1, y: -1 }], [8900, { x: 0, y: 0, sy: .3 }], [9900, { sy: 1 }]),
        hold('left', [1500, { y: -1 }], [2150, { y: 0 }], [2350, { y: -1 }], [3000, { y: 0 }], [3200, { y: -1 }], [3850, { y: 0 }], [7300, { y: -4 }], [7450, { y: -2 }], [7600, { y: -4 }], [7750, { y: -2 }], [7900, { y: -4 }], [8300, { y: 0 }]),
        hold('right', [4150, { x: -1, y: 1 }], [4300, { x: 0, y: -4 }], [4900, { y: -2 }], [5500, { y: 0 }], [7300, { y: -4 }], [7450, { y: -2 }], [7600, { y: -4 }], [7750, { y: -2 }], [7900, { y: -4 }], [8300, { y: 0 }]),
        hold('top', ...beat(4300, 5700, 50, { x: -.4 }, { x: .4 }), [5700, { x: 0 }]),
        glide('hop', ...leap(7300, 5, 300), ...leap(7600, 5, 300), ...leap(7900, 3, 260)),
      ];
    },
  },
  ...pastimes,
};
