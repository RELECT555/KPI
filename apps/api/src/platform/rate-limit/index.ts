import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Clock } from '../clock/index.js';
import { db, type Database } from '../db/index.js';
import { rateLimitBuckets } from './tables.js';

export interface RateRule {
  max: number;
  windowSeconds: number;
}

export interface RateDecision {
  allowed: boolean;
  /** Seconds until the window resets. */
  retryAfter: number;
}

// Limits for the few operations the service guards itself (login); everything
// else is the edge's job.
export interface RateLimiter {
  hit(subject: string, rule: RateRule): Promise<RateDecision>;
}

export class PostgresRateLimiter implements RateLimiter {
  constructor(
    private readonly clock: Clock,
    private readonly exec: Database = db,
  ) {}

  async hit(subject: string, rule: RateRule): Promise<RateDecision> {
    const now = this.clock.now().getTime();
    const windowMs = rule.windowSeconds * 1000;
    const windowStart = new Date(Math.floor(now / windowMs) * windowMs);
    const key = createHash('sha256').update(subject).digest('hex');

    // One statement: concurrent hits on two replicas both count.
    const [row] = await this.exec
      .insert(rateLimitBuckets)
      .values({ key, windowStart, hits: 1 })
      .onConflictDoUpdate({
        target: [rateLimitBuckets.key, rateLimitBuckets.windowStart],
        set: { hits: sql`${rateLimitBuckets.hits} + 1` },
      })
      .returning({ hits: rateLimitBuckets.hits });

    const retryAfter = Math.max(1, Math.ceil((windowStart.getTime() + windowMs - now) / 1000));
    return { allowed: (row?.hits ?? 1) <= rule.max, retryAfter };
  }
}
