import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { DraftKeeper, reduce, tidy } from '../src/chat/kept.ts';

class Store {
  [key: string]: unknown;
}
Object.defineProperties(Store.prototype, {
  getItem: { value(this: Store, key: string) { return this[key] ?? null; } },
  setItem: { value(this: Store, key: string, text: string) { this[key] = text; } },
  removeItem: { value(this: Store, key: string) { delete this[key]; } },
});
const open = new Set<string>();
const request = (name: string, options: object, work?: (lock: object | null) => unknown): unknown => {
  if (work) return Promise.resolve(work(open.has(name) ? null : {}));
  open.add(name);
  return new Promise(() => {});
};
const day = 86_400_000;
const place = 'C:\\Work\\Shop';
const set = (name: string, value: unknown): void => void Object.defineProperty(globalThis, name, { value, configurable: true });
const waited = (): Promise<void> => new Promise((done) => setTimeout(done, 330));
const typed = (text: string, cursor = text.length) => ({ text, files: [], cursor });
const store = (): Store => localStorage as unknown as Store;
const said = async (keeper: DraftKeeper, session: string) => (await keeper.take(place, session))?.text;

set('window', globalThis);
set('navigator', { locks: { request } });
beforeEach(() => {
  set('localStorage', new Store());
  open.clear();
});

test('keeps files by path and drops pasted pictures', () => {
  const files = [
    { name: 'a.cs:3-5', path: 'C:\\a.cs', from: 3, to: 5 },
    { name: 'shot.png', path: 'C:\\shot.png', mediaType: 'image/png', data: 'AAAA' },
    { name: 'image.png', mediaType: 'image/png', data: 'BBBB' },
    { name: 'unused.cs', path: 'C:\\unused.cs' },
  ];
  assert.deepEqual(reduce({ text: 'see [@a.cs:3-5] and [@shot.png] [@image.png]', files }), {
    text: 'see [@a.cs:3-5] and [@shot.png]',
    files: [{ name: 'a.cs:3-5', path: 'C:\\a.cs', from: 3, to: 5 }, { name: 'shot.png', path: 'C:\\shot.png' }],
    reread: ['C:\\shot.png'],
    lost: true,
  });
});

test('keeps pasted text, unless there is too much of it', async () => {
  const message = { text: 'see [@Pasted text, 50 lines] now', files: [{ name: 'Pasted text, 50 lines', text: 'row\n'.repeat(50) }] };
  assert.deepEqual(reduce(message), { ...message, reread: [], lost: false });
  assert.deepEqual(reduce(message, 10), { text: 'see  now', files: [], reread: [], lost: true });
  Object.defineProperty(store(), 'setItem', { value(this: Store, key: string, text: string) {
    if (text.length > 200) throw new Error('full');
    this[key] = text;
  } });
  const keeper = new DraftKeeper();
  keeper.save(place, 'one', { ...message, cursor: 0 });
  await waited();
  open.clear();
  const back = await new DraftKeeper().take(place, 'one');
  assert.deepEqual([back?.text, back?.lost], ['see  now', true]);
});

test('text without files stays as typed', () => assert.deepEqual(reduce({ text: ' two\nlines ', files: [] }), { text: ' two\nlines ', files: [], reread: [], lost: false }));

test('every session has its own text, with the cursor', async () => {
  const keeper = new DraftKeeper();
  keeper.save(place, 'one', typed('first text', 5));
  keeper.leave(typed('first text', 5));
  assert.equal(await said(keeper, 'two'), undefined);
  keeper.save(place, 'two', typed('second text'));
  keeper.leave(typed('second text'));
  const back = await keeper.take(place, 'one');
  assert.deepEqual([back?.text, back?.cursor], ['first text', 5]);
  keeper.leave(typed('first text'));
  assert.equal(await said(keeper, 'two'), 'second text');
});

test('a pasted picture survives a switch, but not a restart', async () => {
  const keeper = new DraftKeeper();
  const message = { text: 'look [@image.png]', files: [{ name: 'image.png', mediaType: 'image/png', data: 'BBBB' }], cursor: 4 };
  keeper.save(place, 'one', message);
  keeper.leave(message);
  const back = await keeper.take(place, 'one');
  assert.deepEqual([back?.text, back?.files, back?.lost], [message.text, message.files, false]);
  keeper.leave(message);
  const later = await new DraftKeeper().take(place, 'one');
  assert.deepEqual([later?.text, later?.files, later?.lost], ['look', [], true]);
});

test('text that is sent or emptied is gone', async () => {
  const keeper = new DraftKeeper();
  keeper.save(place, 'one', typed('text'));
  await waited();
  assert.equal(keeper.has(place, 'one'), true);
  keeper.save(place, 'one', typed(''));
  await waited();
  assert.equal(keeper.has(place, 'one'), false);
});

test('emptied right after it came back, it is gone too', async () => {
  const keeper = new DraftKeeper();
  keeper.save(place, 'one', typed('text'));
  keeper.leave(typed('text'));
  await keeper.take(place, 'one');
  keeper.leave(typed(''));
  assert.equal(keeper.has(place, 'one'), false);
});

test('a new chat that becomes a session takes its text along', async () => {
  const keeper = new DraftKeeper();
  keeper.save(place, '', typed('sent'));
  await waited();
  keeper.save(place, '', typed(''));
  keeper.save(place, 'new', typed('next'));
  await waited();
  assert.deepEqual([keeper.has(place, ''), keeper.has(place, 'new')], [false, true]);
});

test('text that is open in another chat stays there, and is free when that chat ends', async () => {
  const other = new DraftKeeper();
  const [owner] = open;
  other.save(place, '', typed('mine'));
  await waited();
  const keeper = new DraftKeeper();
  assert.equal(await said(keeper, ''), undefined);
  keeper.leave(typed(''));
  assert.equal(keeper.has(place, ''), true);
  open.delete(owner!);
  assert.equal(await said(keeper, ''), 'mine');
});

test('text typed before a folder is open stays in the box', () => {
  assert.equal(new DraftKeeper().leave(typed('early')), false);
  assert.deepEqual(Object.keys(localStorage), []);
});

test('a second switch during the first one wins', async () => {
  const ended = new DraftKeeper();
  ended.save(place, 'one', typed('text'));
  await waited();
  open.clear();
  const keeper = new DraftKeeper();
  const late = keeper.take(place, 'one');
  keeper.leave(typed(''));
  const next = keeper.take(place, 'two');
  assert.deepEqual([await late, await next], [null, null]);
  assert.equal(keeper.has(place, 'one'), true);
});

test('a deleted session loses its text, the others keep theirs', () => {
  const keeper = new DraftKeeper();
  for (const session of ['one', 'two']) {
    keeper.save(place, session, typed(session));
    keeper.leave(typed(session));
  }
  keeper.forget(place, ['one']);
  assert.deepEqual([keeper.has(place, 'one'), keeper.has(place, 'two')], [false, true]);
});

test('text of an older version goes to its session, and old text is dropped', () => {
  const old = { owner: 'x', session: 'one', text: 'from before', files: [], reread: [], lost: false };
  store()['draft:c:\\work\\shop'] = JSON.stringify(old);
  store()['draft:c:\\work\\shop|two'] = JSON.stringify({ ...old, time: Date.now() - 31 * day, cursor: 0 });
  store()['draft:c:\\work\\shop|three'] = JSON.stringify({ ...old, time: Date.now() - 29 * day, cursor: 0 });
  store()['draft:c:\\work\\shop|four'] = 'not json';
  store()['last:c:\\work\\shop'] = 'one';
  tidy();
  assert.deepEqual(Object.keys(store()).toSorted(), ['draft:c:\\work\\shop|one', 'draft:c:\\work\\shop|three', 'last:c:\\work\\shop']);
});
