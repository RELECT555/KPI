import { usersTable } from '../../../users/adapters/outbound/tables.js'; // edge access -> users
import { departmentsTable } from '../../../departments/adapters/outbound/tables.js'; // expect: boundaries/dependencies

export const accessTable = ['access', usersTable, departmentsTable];
