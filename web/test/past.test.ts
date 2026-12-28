import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { keepPast, pastOf, PastPrompts } from '../src/chat/past.ts';

const place = 'C:\\Work\\Shop';
const plain = (text: string) => ({ text, files: [] });

beforeEach(() => {
  const kept = new Map<string, string>();
  const value = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, text: string) => void kept.set(key, text) };
  Object.defineProperty(globalThis, 'localStorage', { value, configurable: true });
});

test('Up goes back, Down returns to what was typed', () => {
  const past = new PastPrompts();
  const list = () => [plain('third'), plain('second'), plain('third'), plain(''), plain('first')];
  const step = (back: boolean, text: string, cursor = 0) => past.step(back, plain(text), cursor, list)?.text;
  assert.equal(step(false, 'mine'), undefined);
  assert.equal(step(true, 'mine', 2), undefined);
  assert.equal(step(true, 'mine'), 'third');
  assert.equal(step(true, 'third'), 'second');
  assert.equal(step(true, 'second'), 'first');
  assert.equal(step(true, 'first'), undefined);
  assert.equal(step(false, 'first', 2), undefined);
  assert.equal(step(false, 'first', 5), 'second');
  assert.equal(step(false, 'second', 6), 'third');
  assert.equal(step(false, 'third', 5), 'mine');
  assert.equal(step(false, 'mine', 4), undefined);
});

test('an edited prompt becomes the text to return to', () => {
  const past = new PastPrompts();
  const list = () => [plain('one'), plain('two')];
  past.step(true, plain(''), 0, list);
  assert.equal(past.step(true, plain('one more'), 0, list)?.text, 'one');
  assert.equal(past.step(false, plain('one'), 0, list)?.text, 'one more');
});

test('a folder keeps its last prompts once, without pictures and very long ones', () => {
  for (let i = 0; i < 35; i++) keepPast(place, plain(`prompt ${i}`));
  keepPast(place, plain('prompt 20'));
  keepPast(place, plain('x'.repeat(5000)));
  keepPast(place, { text: 'See [@a.cs] and [@image.png]', files: [{ name: 'a.cs', path: 'C:\\a.cs' }, { name: 'image.png', mediaType: 'image/png', data: 'AA' }] });
  const items = pastOf(place.toUpperCase());
  assert.equal(items.length, 30);
  assert.deepEqual([items[0]!.text, items[0]!.files.map((file) => file.name)], ['See [@a.cs] and', ['a.cs']]);
  assert.equal(items[1]!.text, 'prompt 20');
  assert.equal(items.filter(({ text }) => text === 'prompt 20').length, 1);
  assert.deepEqual(pastOf('C:\\Other'), []);
});
