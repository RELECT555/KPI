// Use-cases never reach adapters or the module's own wiring.
import { usersRepository } from '../adapters/outbound/repository.js'; // expect: boundaries/dependencies
import { usersTable } from '../adapters/outbound/tables.js'; // expect: boundaries/dependencies
import { usersModule } from '../users-module.js'; // expect: boundaries/dependencies

export const layers = [usersRepository, usersTable, usersModule];
