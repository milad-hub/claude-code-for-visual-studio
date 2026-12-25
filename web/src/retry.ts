export interface Retry { reason: string; at: number; attempt: number; max: number }

const reasons: Record<number, string> = { 401: 'The sign-in was refused', 403: 'The sign-in was refused', 408: 'The request took too long', 429: 'Too many requests', 529: 'Claude is overloaded' };

export function retryOf(event: Record<string, any>, now: number): Retry {
  const status = Number(event.error_status) || 0;
  return {
    reason: reasons[status] ?? (status >= 500 ? 'The server had an error' : status ? `The request failed (${status})` : 'No connection to Claude'),
    at: now + (Number(event.retry_delay_ms) || 0),
    attempt: Number(event.attempt) || 1,
    max: Number(event.max_retries) || 0,
  };
}

export function retryText(retry: Retry, now: number): string {
  const seconds = Math.ceil((retry.at - now) / 1000);
  return `Trying again ${seconds > 0 ? `in ${seconds} s` : 'now'} · attempt ${retry.attempt}${retry.max ? ` of ${retry.max}` : ''}`;
}
