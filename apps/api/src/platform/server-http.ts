import { closeDb } from './db/index.js';
import { buildContainer } from './di/index.js';
import { buildApp } from './http/index.js';
import { runRole } from './lifecycle/index.js';

// Role `http`: REST, the only role of the api (docs/decisions.md D-K2).
// Deliberately trivial: build the container, build the app, run. All wiring
// decisions live in di/, all HTTP concerns in http/, shutdown in lifecycle/.
const container = await buildContainer();
const app = await buildApp({ registerRoutes: container.registerRoutes });

await runRole(app, [
  { name: 'container', close: () => container.close() },
  { name: 'database', close: () => closeDb() },
]);
