import assert from 'node:assert/strict';
import test from 'node:test';
import { CircuitBreaker, LeakyBucket, SlidingWindowCounter, SlidingWindowLog, TokenBucket, createRateLimitMiddleware, retryWithBackoff } from '../src/index.mjs';

test('TokenBucket refills smoothly with fake clock', () => {
  let now = 0;
  const tb = new TokenBucket({ capacity: 3, refillPerSecond: 1, clock: () => now });
  assert.equal(tb.consume('u1').allowed, true);
  assert.equal(tb.consume('u1').allowed, true);
  assert.equal(tb.consume('u1').allowed, true);
  const blocked = tb.consume('u1');
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterMs >= 900);
  now += 1500;
  assert.equal(tb.consume('u1').allowed, true);
});

test('SlidingWindowLog, SlidingWindowCounter, and LeakyBucket enforce limits', () => {
  let now = 1000;
  const log = new SlidingWindowLog({ limit: 2, windowMs: 1000, clock: () => now });
  assert.equal(log.consume('a').allowed, true);
  assert.equal(log.consume('a').allowed, true);
  assert.equal(log.consume('a').allowed, false);
  now += 1001;
  assert.equal(log.consume('a').allowed, true);

  let now2 = 0;
  const swc = new SlidingWindowCounter({ limit: 2, windowMs: 1000, clock: () => now2 });
  assert.equal(swc.consume('b').allowed, true);
  assert.equal(swc.consume('b').allowed, true);
  assert.equal(swc.consume('b').allowed, false);

  let now3 = 0;
  const lb = new LeakyBucket({ capacity: 2, leakPerSecond: 2, clock: () => now3 });
  assert.equal(lb.consume('c').allowed, true);
  assert.equal(lb.consume('c').allowed, true);
  assert.equal(lb.consume('c').allowed, false);
  now3 += 600;
  assert.equal(lb.consume('c').allowed, true);
});

test('CircuitBreaker transitions CLOSED -> OPEN -> HALF_OPEN -> CLOSED', async () => {
  let now = 0;
  const cb = new CircuitBreaker({ failureThreshold: 2, recoveryTimeoutMs: 1000, successThreshold: 2, clock: () => now });
  await assert.rejects(() => cb.execute(async () => { throw new Error('boom'); }));
  await assert.rejects(() => cb.execute(async () => { throw new Error('boom'); }));
  assert.equal(cb.state, 'OPEN');
  await assert.rejects(() => cb.execute(async () => 'ok'), /OPEN/);

  now += 1001;
  assert.equal(await cb.execute(async () => 'ok'), 'ok');
  assert.equal(cb.state, 'HALF_OPEN');
  assert.equal(await cb.execute(async () => 'ok'), 'ok');
  assert.equal(cb.state, 'CLOSED');
});

test('retryWithBackoff and HTTP middleware emit RateLimit headers', async () => {
  let calls = 0;
  const val = await retryWithBackoff(async () => {
    calls += 1;
    if (calls < 3) throw new Error('temp');
    return 'done';
  }, { retries: 3, sleep: async () => {} });
  assert.equal(val, 'done');
  assert.equal(calls, 3);

  const limiter = new TokenBucket({ capacity: 1, refillPerSecond: 1 });
  const mw = createRateLimitMiddleware(limiter, { keyFn: () => 'client-1' });
  const makeRes = () => ({ headers: {}, statusCode: 200, body: '', setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } });
  const r1 = makeRes();
  assert.equal(mw({}, r1), true);
  assert.equal(r1.headers['RateLimit-Remaining'], '0');
  const r2 = makeRes();
  assert.equal(mw({}, r2), false);
  assert.equal(r2.statusCode, 429);
  assert.ok(r2.headers['Retry-After']);
});
