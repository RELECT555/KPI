// The domain is pure: no other layer, no platform, no other module.
import type { UsersPort } from '../ports/port.js'; // expect: boundaries/dependencies
import { usersUseCase } from '../application/use-case.js'; // expect: boundaries/dependencies
import { config } from '../../../platform/config/index.js'; // expect: boundaries/dependencies
import type { DepartmentsPort } from '../../departments/ports/port.js'; // expect: boundaries/dependencies
import { DomainError } from '../../../shared/errors/index.js';

export const impure = [usersUseCase, config, DomainError];
export type Impure = [UsersPort, DepartmentsPort];
