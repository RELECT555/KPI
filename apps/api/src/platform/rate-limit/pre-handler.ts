import type { FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import { tooManyRequests } from '../http/transport-error.js';
import type { RateLimiter, RateRule } from './index.js';

export interface RateLimitSubject {
  /** Namespaced subject, e.g. `login:email:<email>`; `null` skips this rule. */
  key(req: FastifyRequest): string | null;
  rule: RateRule;
}

/** Every subject counts; the first exceeded one answers 429 with `Retry-After` (D-10). */
export function rateLimit(limiter: RateLimiter, code: string, subjects: RateLimitSubject[]): preHandlerAsyncHookHandler {
  return async (req) => {
    let retryAfter = 0;
    for (const subject of subjects) {
      const key = subject.key(req);
      if (key === null) continue;
      const decision = await limiter.hit(key, subject.rule);
      if (!decision.allowed) retryAfter = Math.max(retryAfter, decision.retryAfter);
    }
    if (retryAfter > 0) throw tooManyRequests(code, retryAfter);
  };
}
