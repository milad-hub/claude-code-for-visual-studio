export interface Pose { x?: number; y?: number; r?: number; sx?: number; sy?: number; o?: number }
export type Key = [at: number, pose: Pose, ease?: string];
export interface Track { part: string; keys: Key[]; smooth: boolean }
export interface Prop { at: [x: number, y: number]; art: string[]; on?: 'hop' | 'top'; behind?: boolean; origin?: [x: number, y: number] }
export interface Act { time: number; high?: boolean; props?: Record<string, Prop>; tracks: (room: number) => Track[] }

export const figure = ['all', 'hop', 'top', 'left', 'right', 'eyes', 'odd', 'even'];
export const inks: Record<string, string> = {
  r: '#e5534b',
  R: '#b93a35',
  y: '#f2b83b',
  Y: '#d08f1f',
  g: '#4fae6a',
  G: '#33834c',
  b: '#4d94e0',
  B: '#2f6db3',
  p: '#9a6ee0',
  P: '#7448b8',
  s: 'light-dark(#a3a7b5, #b9bcc6)',
  d: '#8b8f9c',
  D: '#686c7a',
  n: '#8a5a3c',
  k: '#1c1e26',
  w: 'light-dark(#c3c8d6, #e9ebf1)',
  m: '#ec7fa9',
  o: '#ee8a34',
  a: 'var(--accent)',
};

export const linear = 'linear';
export const swing = 'ease-in-out';
export const rising = 'cubic-bezier(.2,.7,.4,1)';
export const falling = 'cubic-bezier(.6,0,.9,.6)';
export const springy = 'cubic-bezier(.3,1.7,.5,1)';

export const hold = (part: string, ...keys: Key[]): Track => ({ part, keys, smooth: false });
export const glide = (part: string, ...keys: Key[]): Track => ({ part, keys, smooth: true });
export const shown = (part: string, from: number, to: number): Track => hold(part, [from, { o: 1 }], [to, { o: 0 }]);
export const leap = (at: number, height: number, time: number): Key[] => [
  [at, { y: 0 }, rising],
  [at + time / 2, { y: -height }, falling],
  [at + time, { y: 0 }],
];
export const squash = (at: number, depth = 0.3): Key[] => [
  [at, { sx: 1, sy: 1 }, rising],
  [at + 70, { sx: 1 + depth / 2, sy: 1 - depth }, swing],
  [at + 210, { sx: 1 - depth / 5, sy: 1 + depth / 4 }, swing],
  [at + 340, { sx: 1, sy: 1 }],
];
export const beat = (from: number, to: number, period: number, ...poses: Pose[]): Key[] =>
  Array.from({ length: Math.round((to - from) / period) }, (_, i): Key => [from + i * period, poses[i % poses.length]!]);
export const steps = (from: number, to: number): Track[] => [
  hold('odd', ...beat(from, to, 110, { y: -1 }, { y: 0 }), [to, { y: 0 }]),
  hold('even', ...beat(from, to, 110, { y: 0 }, { y: -1 }), [to, { y: 0 }]),
];
export const along = (from: number, to: number, place: (p: number) => Pose): Key[] => {
  const count = Math.ceil((to - from) / 50);
  return Array.from({ length: count + 1 }, (_, i): Key => [from + ((to - from) * i) / count, place(i / count), linear]);
};
export const blink = (at: number): Key[] => [[at, { sy: .15 }], [at + 130, { sy: 1 }]];
export const letter = ['ssss', '..s.', '.s..', 'ssss'];
export const note = ['.pppp', '.p..p', '.p..p', 'pp.pp'];
export const puff = ['.ss.', 'ssss', '.ss.'];
const ring = [
  '.....c.....',
  '..c..c..c..',
  '...c...c...',
  '.c.......c.',
  '...........',
  'cc...w...cc',
  '...........',
  '.c.......c.',
  '...c...c...',
  '..c..c..c..',
  '.....c.....',
];
export const colored = (ink: string): string[] => ring.map((row) => row.replaceAll('c', ink));
export const star = ['..y..', 'yyyyy', '.yyy.', '.y.y.'];
export const wearing = (part: string, from: number, to: number): Track =>
  glide(part, [from, { y: -4, o: 0 }, falling], [from + 300, { y: 0, o: 1 }], [to - 300, { y: 0, o: 1 }, falling], [to, { y: -4, o: 0 }]);
export const fires = [
  ['...r....', '..rr..r.', '..ror.r.', '.rroorr.', 'rroyyor.', 'royyyyor', '.oyyyyo.', '..oyyo..'],
  ['.....r..', '.r..rr..', '.r.rorr.', '.rroorr.', '.royyorr', 'royyyyor', '.oyyyyo.', '..oyyo..'],
];
export const flame = ['.y.', '.yy', 'yoy', '.o.'];
export const heart = ['m.m', 'mmm', '.m.'];
export const drop = (part: string, at: number, to: number, from = 14): Track =>
  glide(
    part,
    [at, { y: -from, o: 0 }],
    [at + 1, { o: 1 }, falling],
    [at + 380, { y: 0 }, rising],
    [at + 470, { y: -1.5 }, falling],
    [at + 560, { y: 0 }],
    [to, { y: 0, o: 1 }, falling],
    [to + 400, { y: 4, o: 0 }],
  );
export const grow = (part: string, at: number, to: number): Track =>
  glide(
    part,
    [at, { sx: 0.1, sy: 0.1, o: 0 }],
    [at + 1, { o: 1 }, springy],
    [at + 500, { sx: 1, sy: 1 }],
    [to, { sx: 1, sy: 1, o: 1 }, falling],
    [to + 350, { sx: 0.1, sy: 0.1, o: 0 }],
  );
export const burn = (part: string, at: number, to: number): Track =>
  hold(part, [at, { o: 1, sx: 0.5, sy: 0.5 }], ...beat(at + 90, to, 120, { sx: 1, sy: 1 }, { sx: -1, sy: 1.15 }, { sx: 1, sy: 0.85 }, { sx: -1, sy: 1 }), [
    to,
    { o: 0 },
  ]);
export const float = (part: string, at: number, height = 8): Track =>
  glide(part, [at, { y: 2, o: 0 }], [at + 150, { y: 0, o: 1 }, rising], [at + 900, { y: -height * 0.75, o: 1 }, linear], [at + 1300, { y: -height, o: 0 }]);
