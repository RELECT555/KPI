// Another module's tables.ts is open only to tables.ts, for a foreign key.
import { usersTable } from './tables.js';
import { departmentsTable } from '../../../departments/adapters/outbound/tables.js'; // expect: boundaries/dependencies

export const foreignKeys = [usersTable, departmentsTable];
