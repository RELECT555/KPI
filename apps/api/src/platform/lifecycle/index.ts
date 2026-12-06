import type { FastifyInstance } from 'fastify';
import { config } from '../config/index.js';

// Something a role must release on the way out (the pg pool, other clients,
// pollers). Closed in the order given, after the server stops taking
// work — so the pool goes last, once nothing can still issue a query.
export interface Resource {
  name: string;
  close: () => Promise<void>;
}

export interface ShutdownDeps {
  app: FastifyInstance;
  resources: readonly Resource[];
  timeoutMs: number;
  exit: (code: number) => void;
}

// Graceful shutdown, in a fixed order:
//  1. `app.close()` — stop accepting; in-flight requests finish; requests that
//     still arrive get 503 (Fastify's return503OnClosing), so the replica drains.
//  2. Resources, in order.
//  3. Exit 0, or 1 if any step failed.
// Past `timeoutMs` the process exits 1 with whatever is still pending: a hung
// drain must not outlive the orchestrator's grace period and end in SIGKILL.
// Signals after the first are ignored.
export function createShutdown(
  deps: ShutdownDeps,
): (signal: string) => Promise<void> {
  const { app, resources, timeoutMs, exit } = deps;
  let started = false;
  let exited = false;
  const finish = (code: number) => {
    if (exited) return;
    exited = true;
    exit(code);
  };

  return async (signal) => {
    if (started) return;
    started = true;
    app.log.info({ signal, timeoutMs }, 'shutdown started');

    const deadline = setTimeout(() => {
      app.log.error({ timeoutMs }, 'shutdown deadline exceeded');
      finish(1);
    }, timeoutMs);

    // `close()` drops connections idle at that moment only. A keep-alive
    // connection whose request is still running turns idle later and would
    // hold the server open until keepAliveTimeout (72 s), so keep sweeping.
    const sweep = setInterval(() => app.server.closeIdleConnections(), 100);

    let code = 0;
    try {
      await app.close();
    } catch (err) {
      code = 1;
      app.log.error({ err }, 'server close failed');
    } finally {
      clearInterval(sweep);
    }
    for (const resource of resources) {
      try {
        await resource.close();
      } catch (err) {
        code = 1;
        app.log.error({ err, resource: resource.name }, 'resource close failed');
      }
    }

    clearTimeout(deadline);
    app.log.info({ code }, 'shutdown complete');
    finish(code);
  };
}

// Starts a role: SIGTERM/SIGINT handlers first, then listen on PORT.
export async function runRole(
  app: FastifyInstance,
  resources: readonly Resource[],
): Promise<void> {
  const shutdown = createShutdown({
    app,
    resources,
    timeoutMs: config.SHUTDOWN_TIMEOUT_MS,
    exit: (code) => process.exit(code),
  });
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => void shutdown(signal));
  }

  try {
    await app.listen({ port: config.PORT, host: config.HOST });
  } catch (err) {
    app.log.error({ err }, 'listen failed');
    process.exit(1);
  }
}
