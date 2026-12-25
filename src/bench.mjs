import { SlidingWindowCounter, SlidingWindowLog, TokenBucket, LeakyBucket } from './index.mjs';

const iterations = 200_000;
for (const [name, limiter] of [
  ['TokenBucket', new TokenBucket({ capacity: 1_000_000, refillPerSecond: 100_000 })],
  ['SlidingWindowLog', new SlidingWindowLog({ limit: 1_000_000, windowMs: 60_000 })],
  ['SlidingWindowCounter', new SlidingWindowCounter({ limit: 1_000_000, windowMs: 60_000 })],
  ['LeakyBucket', new LeakyBucket({ capacity: 1_000_000, leakPerSecond: 100_000 })],
]) {
  const t0 = performance.now();
  for (let i = 0; i < iterations; i++) limiter.consume(`tenant-${i % 100}`);
  const ms = (performance.now() - t0).toFixed(1);
  console.log(`${name.padEnd(22)} ${iterations} ops in ${ms} ms (${Math.round(iterations / (Number(ms) / 1000)).toLocaleString()} ops/s)`);
}
