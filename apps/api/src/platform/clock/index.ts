import { randomUUID } from 'node:crypto';

// Time and identity are dependencies of a use-case, not global calls
// (docs/architecture/07-engineering.md §1.7): a test passes a fixed clock and a
// counter, the composition root passes these. This file is the one place that
// may call `new Date()` and `randomUUID()` for domain purposes.
export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  uuid(): string;
}

export const systemClock: Clock = { now: () => new Date() };

export const randomIds: IdGenerator = { uuid: () => randomUUID() };
