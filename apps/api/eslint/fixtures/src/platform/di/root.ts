// The composition root may wire anything.
import { departmentsModule } from '../../modules/departments/departments-module.js';
import { usersRepository } from '../../modules/users/adapters/outbound/repository.js';

export const root = [departmentsModule, usersRepository];
