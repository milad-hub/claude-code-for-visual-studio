import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acts, entrances, figure, inks, type Pose } from '../src/acts.ts';

const rest: Required<Pose> = { x: 0, y: 0, r: 0, sx: 1, sy: 1, o: 1 };
const kind: Record<keyof Pose, string> = { x: 'move', y: 'move', r: 'r', sx: 'scale', sy: 'scale', o: 'o' };

test('there are at least ten acts, and some fit a chat', () => {
  assert.ok(Object.keys(acts).length >= 10);
  assert.ok(Object.values(acts).filter((act) => !act.high).length >= 6);
});

for (const [name, act] of Object.entries({ ...acts, ...entrances })) {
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
      for (const prop of Object.keys(act.props ?? {})) assert.ok(seen.has(`${prop}o`), `${prop} is never shown`);
    }
  });
}
