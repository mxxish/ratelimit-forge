/**
 * Circuit Breaker state machine (CLOSED -> OPEN -> HALF_OPEN -> CLOSED) and jittered retry helper.
 */
export class CircuitBreaker {
  constructor({ failureThreshold = 3, recoveryTimeoutMs = 5000, successThreshold = 2, clock = () => Date.now() } = {}) {
    this.failureThreshold = failureThreshold;
    this.recoveryTimeoutMs = recoveryTimeoutMs;
    this.successThreshold = successThreshold;
    this.clock = clock;
    this.state = 'CLOSED';
    this.failures = 0;
    this.successes = 0;
    this.openedAt = 0;
  }

  async execute(fn) {
    const now = this.clock();
    if (this.state === 'OPEN') {
      if (now - this.openedAt >= this.recoveryTimeoutMs) {
        this.state = 'HALF_OPEN';
        this.successes = 0;
      } else {
        const err = new Error('Circuit breaker is OPEN');
        err.code = 'CIRCUIT_OPEN';
        throw err;
      }
    }

    try {
      const result = await fn();
      if (this.state === 'HALF_OPEN') {
        this.successes += 1;
        if (this.successes >= this.successThreshold) {
          this.state = 'CLOSED';
          this.failures = 0;
        }
      } else {
        this.failures = 0;
      }
      return result;
    } catch (err) {
      this.failures += 1;
      if (this.state === 'HALF_OPEN' || this.failures >= this.failureThreshold) {
        this.state = 'OPEN';
        this.openedAt = this.clock();
      }
      throw err;
    }
  }
}

export async function retryWithBackoff(fn, { retries = 3, baseDelayMs = 20, maxDelayMs = 500, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let attempt = 0;
  while (true) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (attempt >= retries) throw err;
      const cap = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
      const delay = Math.round(cap * (0.5 + Math.random() * 0.5));
      await sleep(delay);
      attempt += 1;
    }
  }
}

export function createRateLimitMiddleware(limiter, { keyFn = (req) => req.socket?.remoteAddress || 'global' } = {}) {
  return (req, res, next) => {
    const key = keyFn(req);
    const verdict = limiter.consume(key);
    res.setHeader('RateLimit-Limit', String(verdict.limit));
    res.setHeader('RateLimit-Remaining', String(verdict.remaining));
    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil(verdict.retryAfterMs / 1000))));
      res.statusCode = 429;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Too Many Requests', retryAfterMs: verdict.retryAfterMs }));
      return false;
    }
    if (typeof next === 'function') next();
    return true;
  };
}
