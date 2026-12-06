// shared is a leaf.
import { config } from '../../platform/config/index.js'; // expect: boundaries/dependencies
import type { DepartmentsPort } from '../../modules/departments/ports/port.js'; // expect: boundaries/dependencies

export const upward = config;
export type Upward = DepartmentsPort;
