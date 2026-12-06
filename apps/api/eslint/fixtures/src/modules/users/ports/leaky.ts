// Ports describe; they do not reach into use-cases or adapters.
import { usersUseCase } from '../application/use-case.js'; // expect: boundaries/dependencies
import { usersRepository } from '../adapters/outbound/repository.js'; // expect: boundaries/dependencies
import type { DepartmentsPort } from '../../departments/ports/port.js'; // edge users -> departments

export const leaky = [usersUseCase, usersRepository];
export type Leaky = DepartmentsPort;
