import { expect, it, vi } from 'vitest';
import { POST } from '@/app/api/subscribe/route';
import { createLimiter } from '@/lib/subscribe/limiter';

const insert = vi.hoisted(() => vi.fn().mockResolvedValue('inserted'));
vi.mock('@/lib/subscribe/db', () => ({ insertSubscriber: insert }));

function post(type: string, body: string) {
  return POST(new Request('https://arav.pro/api/subscribe', {
    method: 'POST',
    headers: { 'content-type': type },
    body,
  }));
}

const json = JSON.stringify({ email: 'reader@example.com' });
const form = 'email=reader%40example.com';

it.each([
  ['application/json-seq', json],
  ['application/x-www-form-urlencoded-extra', form],
])('rejects the unsupported media type %s before storing anything', async (type, body) => {
  insert.mockClear();
  const response = await post(type, body);
  expect(response.status).toBe(415);
  expect(insert).not.toHaveBeenCalled();
});

it('still handles case and parameters on both supported media types', async () => {
  expect((await post('Application/JSON ; charset=utf-8', json)).status).toBe(200);
  const response = await post('application/x-www-form-urlencoded;charset=UTF-8', form);
  expect(response.headers.get('location')).toBe('/newsletter/subscribed');
});

it('waits for both rolling limits when the oldest daily try expires first', () => {
  const limiter = createLimiter({ perDay: 3, perMinute: 2 });
  const day = 86_400_000;
  for (const time of [0, day - 10_000, day - 5000]) expect(limiter.take('a', time).ok).toBe(true);
  // The daily slot opens in one second, but both recent tries still count for another 50 seconds.
  expect(limiter.take('a', day - 1000)).toEqual({ ok: false, retryAfter: 51 });
  expect(limiter.take('a', day + 49_999)).toEqual({ ok: false, retryAfter: 1 });
  expect(limiter.take('a', day + 50_000)).toEqual({ ok: true });
});
