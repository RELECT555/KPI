// Another module is reachable only through ports/, and only along a graph edge.
import type { DepartmentsModel } from '../../departments/domain/model.js'; // expect: boundaries/dependencies
import { departmentsUseCase } from '../../departments/application/use-case.js'; // expect: boundaries/dependencies
import { departmentsRepository } from '../../departments/adapters/outbound/repository.js'; // expect: boundaries/dependencies
import { departmentsTable } from '../../departments/adapters/outbound/tables.js'; // expect: boundaries/dependencies
import { departmentsModule } from '../../departments/departments-module.js'; // expect: boundaries/dependencies
import type { AccessPort } from '../../access/ports/port.js'; // expect: boundaries/dependencies
import type { AccessModel as Aliased } from '@modules/access/domain/model.js'; // expect: boundaries/dependencies

export const crossModule = [departmentsUseCase, departmentsRepository, departmentsTable, departmentsModule];
export type CrossModule = [DepartmentsModel, AccessPort, Aliased];
