import { closeDb } from './db/index.js';
import { buildApp } from './http/index.js';
import { runRole } from './lifecycle/index.js';

// Role `http`: REST, the only role of the api (docs/decisions.md D-K2).
// Deliberately trivial: build the app, run. Wiring lives in di/ (added with the
// first module), HTTP concerns in http/, shutdown in lifecycle/.
const app = await buildApp();

await runRole(app, [{ name: 'database', close: () => closeDb() }]);
