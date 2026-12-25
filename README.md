# ratelimit-forge

Zero-dependency **API Reliability Toolkit** for Node.js & Edge runtimes featuring 4 deterministic rate-limiting algorithms, a `CircuitBreaker` state machine, jittered exponential backoff, and RFC-style `RateLimit-*` / `Retry-After` HTTP middleware.

## Included Primitives

- `TokenBucket` — burst-friendly steady refill limiter.
- `SlidingWindowLog` — exact per-request timestamp window.
- `SlidingWindowCounter` — memory-efficient weighted window approximation.
- `LeakyBucket` — smooth traffic-shaping queue limiter.
- `CircuitBreaker` — `CLOSED` → `OPEN` → `HALF_OPEN` state machine.
- `retryWithBackoff` — capped exponential backoff with jitter.
- `createRateLimitMiddleware` — emits `RateLimit-Limit`, `RateLimit-Remaining`, and `Retry-After`.

## Testing & Benchmarks

```bash
npm test
npm run bench
```

## License

MIT — see [LICENSE](LICENSE).
