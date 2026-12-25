import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acts, entrances } from '../src/character/acts.ts';
import { figure, inks, type Pose } from '../src/character/motion.ts';
import { about, daysOn, easter, occasion, occasions } from '../src/character/occasions.ts';

const rest: Required<Pose> = { x: 0, y: 0, r: 0, sx: 1, sy: 1, o: 1 };
const kind: Record<keyof Pose, string> = { x: 'move', y: 'move', r: 'r', sx: 'scale', sy: 'scale', o: 'o' };

test('there are at least thirty acts, and most fit a chat', () => {
  assert.ok(Object.keys(acts).length >= 30);
  assert.ok(Object.values(acts).filter((act) => !act.high).length >= 25);
});

for (const [name, act] of Object.entries({ ...acts, ...entrances, ...occasions })) {
  test(`${name} is drawn and timed correctly`, () => {
    for (const [prop, { art }] of Object.entries(act.props ?? {})) {
      assert.ok(art.every((row) => row.length === art[0]!.length), `${prop} has rows of different length: ${art.map((row) => row.length).join()}`);
      assert.ok(art.join('').replaceAll('.', '').split('').every((ink) => inks[ink]), `${prop} has an unknown colour`);
      assert.ok(!figure.includes(prop), prop);
    }
    for (const room of [60, 100, 560]) {
      const tracks = act.tracks(room);
      const seen = new Set<string>();
      for (const { part, keys } of tracks) {
        const prop = !figure.includes(part);
        assert.ok(!prop || act.props?.[part], `unknown part ${part}`);
        const pose = { ...rest, o: prop ? 0 : 1 };
        let before = 0;
        for (const [at, change] of keys) {
          assert.ok(at >= before && at <= act.time, `${part} goes back in time or runs too long at ${at}`);
          assert.ok(Object.values(change).every(Number.isFinite), `${part} at ${at}`);
          before = at;
          Object.assign(pose, change);
          if (part === 'all') assert.ok(pose.x >= -room, `${part} leaves the box at ${at}`);
        }
        if (prop && keys.some(([, change]) => 'o' in change)) assert.equal(pose.o, 0, `${part} stays visible`);
        if (!prop) assert.deepEqual(pose, rest, `${part} does not return to rest`);
        for (const used of new Set(keys.flatMap(([, change]) => Object.keys(change).map((key) => kind[key as keyof Pose])))) {
          if (used === 'move') continue;
          assert.ok(!seen.has(part + used), `${part} has two tracks for ${used}`);
          seen.add(part + used);
        }
      }
      if (!act.high && !occasions[name]) {
        for (const { part, keys } of tracks) {
          const top = act.props?.[part]?.at[1] ?? 0;
          for (const [at, { y = 0 }] of keys) assert.ok(top + y >= -10.5, `${part} reaches the text of a chat at ${at}`);
        }
      }
      for (const prop of Object.keys(act.props ?? {})) assert.ok(seen.has(`${prop}o`), `${prop} is never shown`);
    }
  });
}

test('every special day is found by its date', () => {
  const on = (year: number, month: number, day: number): string | undefined => occasion(new Date(year, month - 1, day, 12));
  assert.deepEqual([on(2026, 12, 31), on(2027, 1, 1), on(2026, 12, 25), on(2027, 10, 31), on(2027, 2, 14), on(2027, 4, 1)], ['newyear', 'newyear', 'christmas', 'halloween', 'valentine', 'april']);
  assert.deepEqual([on(2026, 3, 21), on(2025, 3, 21), on(2026, 2, 17), on(2025, 1, 29), on(2025, 3, 30), on(2026, 3, 20)], ['nowruz', 'nowruz', 'lunar', 'lunar', 'eid', 'eid']);
  assert.deepEqual([on(2026, 4, 5), on(2026, 4, 6), on(2026, 9, 13), on(2028, 9, 12)], ['easter', 'easter', 'programmer', 'programmer']);
  assert.deepEqual([on(2026, 12, 27), on(2026, 4, 7), on(2026, 9, 12), on(2026, 6, 10)], [undefined, undefined, undefined, undefined]);
});

test('the newer special days are found by their dates', () => {
  const days: [string, number, number, number][] = [['yalda', 2026, 12, 21], ['yalda', 2026, 12, 22], ['suri', 2025, 3, 18], ['suri', 2026, 3, 17], ['suri', 2029, 3, 13], ['sizdah', 2026, 4, 2], ['leapday', 2028, 2, 29], ['pi', 2027, 3, 14], ['patrick', 2027, 3, 17], ['earth', 2027, 4, 22], ['moonday', 2027, 7, 20], ['pirate', 2027, 9, 19], ['autumn', 2026, 9, 25], ['autumn', 2027, 9, 15], ['diwali', 2026, 11, 8], ['diwali', 2030, 10, 26], ['thanksgiving', 2026, 11, 26], ['thanksgiving', 2027, 11, 25], ['hanukkah', 2026, 12, 5], ['hanukkah', 2026, 12, 12], ['friday', 2026, 11, 13], ['friday', 2027, 8, 13]];
  for (const [name, year, month, day] of days) assert.equal(occasion(new Date(year, month - 1, day, 12)), name, `${name} ${year}-${month}-${day}`);
  for (const [year, month, day] of [[2026, 12, 4], [2026, 12, 13], [2026, 12, 20], [2026, 12, 23], [2027, 2, 28], [2026, 11, 19], [2026, 3, 10], [2026, 11, 20]] as const) assert.equal(occasion(new Date(year, month - 1, day, 12)), undefined, `${year}-${month}-${day}`);
});

test('every special day has a name and a line about it', () => {
  assert.deepEqual(Object.keys(about).sort(), Object.keys(occasions).sort());
  assert.ok(Object.values(about).every(([title, text]) => title && text && text.length < 70));
  assert.deepEqual(daysOn(new Date(2026, 2, 17, 12)).map((name) => about[name]![0]).sort(), ['Chaharshanbe Suri', 'St. Patrick’s Day']);
});

test('two special days on one date take turns', () => {
  const both = (year: number, month: number, day: number): (string | undefined)[] => [0, 1, 2].map((turn) => occasion(new Date(year, month - 1, day, 12), turn));
  assert.deepEqual(both(2026, 3, 17), ['suri', 'patrick', 'suri']);
  assert.deepEqual(both(2026, 3, 21), ['nowruz', 'eid', 'nowruz']);
  assert.deepEqual(both(2026, 6, 10), [undefined, undefined, undefined]);
});

test('Chaharshanbe Suri comes once a year and Diwali is at a new moon', () => {
  const moon = new Intl.DateTimeFormat('en-u-ca-chinese-nu-latn', { day: 'numeric' });
  for (let year = 2025; year <= 2040; year++) {
    const all = Array.from({ length: 366 }, (_, day) => new Date(year, 0, 1 + day, 12)).filter((date) => date.getFullYear() === year);
    const on = (name: string): Date[] => all.filter((date) => [0, 1, 2].some((turn) => occasion(date, turn) === name));
    assert.equal(on('suri').length, 1, `suri ${year}`);
    const lights = on('diwali');
    assert.equal(lights.length, year >= 2026 && year <= 2035 ? 1 : 0, `diwali ${year}`);
    for (const date of lights) assert.ok([29, 30, 1].includes(Number(moon.formatToParts(date).find((part) => part.type === 'day')!.value)), String(date));
  }
});

test('Easter falls on the known Sundays', () => {
  const text = (year: number): string => `${easter(year).getMonth() + 1}-${easter(year).getDate()}`;
  assert.deepEqual([2024, 2025, 2026, 2027, 2028, 2038].map(text), ['3-31', '4-20', '4-5', '3-28', '4-16', '4-25']);
});

test('every special day has an act', () => {
  const found = new Set<string>();
  for (let day = 0; day < 1096; day++) for (const turn of [0, 1]) found.add(occasion(new Date(2026, 0, 1 + day, 12), turn) ?? '');
  for (const name of Object.keys(occasions)) assert.ok(found.has(name), name);
  for (const name of found) assert.ok(!name || occasions[name], name);
});
