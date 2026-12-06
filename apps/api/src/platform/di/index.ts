import type { FastifyInstance } from 'fastify';
import { config } from '../config/index.js';
import { systemClock, type Clock } from '../clock/index.js';
import { createSessionTokens, type SessionTokens } from '../auth/index.js';
import { assertActionDeclarations } from '../extensions/index.js';
import { DrizzleIdempotencyStore, type IdempotencyStore } from '../idempotency/index.js';
import { PostgresRateLimiter, type RateLimiter } from '../rate-limit/index.js';
import { withUnitOfWork, type TxRunner } from '../unit-of-work/index.js';
import { actionDeclarations } from './actions.js';

// THE composition root (docs/architecture/03-modularity.md): the only place that
// knows every concrete class. Manual, no container: order is "infrastructure →
// repositories → modules → routes", and a module is wired by a few lines here.
// Modules are added with their phases (docs/implementation-plan.md).

export interface Infra {
  clock: Clock;
  runInTx: TxRunner;
  tokens: SessionTokens;
  rateLimiter: RateLimiter;
  idempotency: IdempotencyStore;
}

export function buildInfra(): Infra {
  const clock = systemClock;
  return {
    clock,
    runInTx: withUnitOfWork,
    tokens: createSessionTokens({
      secret: config.AUTH_JWT_SECRET,
      ttlSeconds: config.AUTH_SESSION_TTL_SECONDS,
      clock,
    }),
    rateLimiter: new PostgresRateLimiter(clock),
    idempotency: new DrizzleIdempotencyStore(clock),
  };
}

export interface Container {
  registerRoutes: (app: FastifyInstance) => void;
  close: () => Promise<void>;
}

export async function buildContainer(): Promise<Container> {
  assertActionDeclarations(actionDeclarations);
  buildInfra();
  return {
    registerRoutes: () => {
      // Module routes are registered here, each behind the auth hook.
    },
    close: async () => {},
  };
}
