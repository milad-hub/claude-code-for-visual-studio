import assert from 'node:assert/strict';
import { test } from 'node:test';
import { retryOf, retryText } from '../src/chat/retry.ts';

test('a waiting retry says why, when and which attempt', () => {
  const retry = retryOf({ attempt: 2, max_retries: 10, retry_delay_ms: 4200, error_status: 529 }, 1000);
  assert.equal(retry.reason, 'Claude is overloaded');
  assert.equal(retryText(retry, 1000), 'Trying again in 5 s · attempt 2 of 10');
  assert.equal(retryText(retry, 5200), 'Trying again now · attempt 2 of 10');
});

test('other causes have their own words', () => {
  const reason = (error_status: number | null) => retryOf({ error_status }, 0).reason;
  assert.deepEqual([reason(null), reason(429), reason(500), reason(418)], ['No connection to Claude', 'Too many requests', 'The server had an error', 'The request failed (418)']);
});
