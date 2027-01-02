import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isRightToLeft } from '../src/ui/direction.ts';

test('the words decide, not the first letter', () => {
  assert.ok(isRightToLeft('سلام، این کد را بررسی کن'));
  assert.ok(isRightToLeft('OrderTotal.cs را درست کن و تست بنویس'));
  assert.ok(isRightToLeft('שלום, מה שלומך?'));
  assert.ok(!isRightToLeft('The word سلام means hello in Persian'));
  assert.ok(!isRightToLeft('Fix the total'));
  assert.ok(!isRightToLeft('123 + 4'));
  assert.ok(!isRightToLeft(''));
});

test('code, files and addresses do not count', () => {
  assert.ok(isRightToLeft('`public static decimal Total(Order order)` اشتباه است'));
  assert.ok(isRightToLeft('[@Order Total With Long Name.cs] را ببین'));
  assert.ok(isRightToLeft('https://example.com/a/b/c/d/e را باز کن'));
  assert.ok(!isRightToLeft('Show `سلام دنیا` in the title'));
});
