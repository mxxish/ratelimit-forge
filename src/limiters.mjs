/**
 * Zero-dependency Rate Limiting algorithms with injectable clock for deterministic testing.
 */
export class TokenBucket {
  constructor({ capacity, refillPerSecond, clock = () => Date.now() }) {
    this.capacity = capacity;
    this.refillPerSecond = refillPerSecond;
    this.clock = clock;
    this.buckets = new Map();
  }

  consume(key, tokens = 1) {
    const now = this.clock();
    let b = this.buckets.get(key);
    if (!b) {
      b = { tokens: this.capacity, lastRefill: now };
      this.buckets.set(key, b);
    } else {
      const elapsedSec = Math.max(0, (now - b.lastRefill) / 1000);
      b.tokens = Math.min(this.capacity, b.tokens + elapsedSec * this.refillPerSecond);
      b.lastRefill = now;
    }

    if (b.tokens >= tokens) {
      b.tokens -= tokens;
      return {
        allowed: true,
        remaining: Math.floor(b.tokens),
        limit: this.capacity,
        retryAfterMs: 0,
      };
    }

    const deficit = tokens - b.tokens;
    const retryAfterMs = Math.ceil((deficit / this.refillPerSecond) * 1000);
    return {
      allowed: false,
      remaining: 0,
      limit: this.capacity,
      retryAfterMs,
    };
  }
}

export class SlidingWindowLog {
  constructor({ limit, windowMs, clock = () => Date.now() }) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.clock = clock;
    this.logs = new Map();
  }

  consume(key) {
    const now = this.clock();
    const cutoff = now - this.windowMs;
    const timestamps = (this.logs.get(key) || []).filter((ts) => ts > cutoff);
    if (timestamps.length >= this.limit) {
      this.logs.set(key, timestamps);
      const retryAfterMs = Math.max(1, timestamps[0] + this.windowMs - now);
      return { allowed: false, remaining: 0, limit: this.limit, retryAfterMs };
    }
    timestamps.push(now);
    this.logs.set(key, timestamps);
    return { allowed: true, remaining: this.limit - timestamps.length, limit: this.limit, retryAfterMs: 0 };
  }
}

export class SlidingWindowCounter {
  constructor({ limit, windowMs, clock = () => Date.now() }) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.clock = clock;
    this.state = new Map();
  }

  consume(key) {
    const now = this.clock();
    const curWin = Math.floor(now / this.windowMs);
    const elapsedRatio = (now % this.windowMs) / this.windowMs;
    let s = this.state.get(key) || { win: curWin, cur: 0, prev: 0 };

    if (curWin !== s.win) {
      s = curWin === s.win + 1 ? { win: curWin, prev: s.cur, cur: 0 } : { win: curWin, prev: 0, cur: 0 };
    }

    const estimated = s.prev * (1 - elapsedRatio) + s.cur;
    if (estimated >= this.limit) {
      this.state.set(key, s);
      const retryAfterMs = Math.max(1, this.windowMs - (now % this.windowMs));
      return { allowed: false, remaining: 0, limit: this.limit, retryAfterMs };
    }

    s.cur += 1;
    this.state.set(key, s);
    return { allowed: true, remaining: Math.max(0, Math.floor(this.limit - estimated - 1)), limit: this.limit, retryAfterMs: 0 };
  }
}

export class LeakyBucket {
  constructor({ capacity, leakPerSecond, clock = () => Date.now() }) {
    this.capacity = capacity;
    this.leakPerSecond = leakPerSecond;
    this.clock = clock;
    this.buckets = new Map();
  }

  consume(key) {
    const now = this.clock();
    let b = this.buckets.get(key) || { level: 0, lastLeak: now };
    const leaked = Math.max(0, (now - b.lastLeak) / 1000) * this.leakPerSecond;
    b.level = Math.max(0, b.level - leaked);
    b.lastLeak = now;

    if (b.level + 1 <= this.capacity) {
      b.level += 1;
      this.buckets.set(key, b);
      return { allowed: true, remaining: Math.floor(this.capacity - b.level), limit: this.capacity, retryAfterMs: 0 };
    }
    this.buckets.set(key, b);
    const retryAfterMs = Math.ceil(((b.level + 1 - this.capacity) / this.leakPerSecond) * 1000);
    return { allowed: false, remaining: 0, limit: this.capacity, retryAfterMs };
  }
}
