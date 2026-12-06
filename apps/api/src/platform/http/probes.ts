import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { db } from '../db/index.js';

export type Role = 'http';

// One hard dependency of a role. A failing check takes the replica out of
// rotation; it must therefore be something the role cannot work without.
// Optional infra is reported as degradation, never as a check here.
export interface ReadinessCheck {
  name: string;
  check: () => Promise<unknown>;
}

export const databaseCheck: ReadinessCheck = {
  name: 'database',
  check: () => db.execute(sql`SELECT 1`),
};

// The `http` role serves both probes on its own port; they are reachable from
// outside through the proxy as /api/health and /api/readiness.
export function registerProbes(
  app: FastifyInstance,
  role: Role,
  checks: readonly ReadinessCheck[],
): void {
  // Liveness: is the process up? No dependencies checked — a failing DB must
  // not cause a supervisor to kill an otherwise healthy process.
  app.get('/health', { schema: { hide: true } }, async () => ({
    status: 'ok',
    role,
  }));

  // Readiness: can this instance take traffic? Hard dependencies of THIS role
  // only. During shutdown Fastify answers 503 by itself (return503OnClosing),
  // which is what drains the replica.
  app.get('/readiness', { schema: { hide: true } }, async (req, reply) => {
    for (const { name, check } of checks) {
      try {
        await check();
      } catch (err) {
        req.log.error({ err, dependency: name }, 'readiness check failed');
        return reply
          .status(503)
          .send({ status: 'error', role, message: `${name} unavailable` });
      }
    }
    return { status: 'ok', role };
  });
}
