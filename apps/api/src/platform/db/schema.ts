// Schema barrel — drizzle-kit reads ONLY this file (see drizzle.config.ts).
//
// Table definitions are co-located with the module that owns them, in
// `src/modules/<name>/adapters/outbound/tables.ts`, and re-exported here.
// Ownership: docs/architecture/module-graph.json.
//
// ⚠ A module whose tables.ts is not re-exported here is invisible to
// `db:generate` — its tables will simply never appear in a migration, with no
// error. Adding a module means adding a line here.

// Modules, in graph order (docs/architecture/module-graph.json).
export * from '../../modules/activity/adapters/outbound/tables.js';
export * from '../../modules/departments/adapters/outbound/tables.js';
export * from '../../modules/directories/adapters/outbound/tables.js';
export * from '../../modules/users/adapters/outbound/tables.js';
export * from '../../modules/invites/adapters/outbound/tables.js';
export * from '../../modules/periods/adapters/outbound/tables.js';
export * from '../../modules/metrics/adapters/outbound/tables.js';
export * from '../../modules/reviews/adapters/outbound/tables.js';
export * from '../../modules/publications/adapters/outbound/tables.js';

// Platform tables (module-graph.json `platformTables`).
export * from '../idempotency/tables.js';
export * from '../rate-limit/tables.js';
