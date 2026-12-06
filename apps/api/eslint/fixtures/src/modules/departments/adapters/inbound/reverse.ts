// Edges point one way: departments does not depend on users.
import type { UsersPort } from '../../../users/ports/port.js'; // expect: boundaries/dependencies
import type { RecordChanges } from '../../../activity/ports/record-changes.js'; // kernel

export type Reverse = [UsersPort, RecordChanges];
