import { DrizzleChangeRecorder } from './adapters/outbound/drizzle-change-recorder.js';
import type { ChangeRecorder } from './ports/index.js';

// DEFERRED: reading the history of a record (`activityList`) arrives with the
// first screen that shows it; today the module only writes.
export interface ActivityModule {
  recorder: ChangeRecorder;
}

export function buildActivityModule(): ActivityModule {
  return { recorder: new DrizzleChangeRecorder() };
}
