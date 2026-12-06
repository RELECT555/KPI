// Everything here is allowed: no line may report.
import type { UsersModel } from '../domain/model.js';
import type { UsersPort } from '../ports/port.js';
import { usersUseCase } from './use-case.js';
import type { DepartmentsPort } from '../../departments/ports/port.js'; // edge users -> departments
import type { DepartmentsPort as Aliased } from '@modules/departments/ports/port.js'; // same edge via the path alias
import type { RecordChanges } from '../../activity/ports/record-changes.js'; // kernel
import { DomainError } from '../../../shared/errors/index.js';
import { config } from '@platform/config/index.js';

export const allowed = [usersUseCase, DomainError, config];
export type Allowed = [UsersModel, UsersPort, DepartmentsPort, Aliased, RecordChanges];
