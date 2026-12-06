import { z } from 'zod';

// Closed objects, explicit response schemas: they ARE the OpenAPI contract the
// web client is generated from.

export const departmentSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    version: z.number().int(),
  })
  .strict()
  .register(z.globalRegistry, { id: 'Department' });

export const departmentListSchema = z.array(departmentSchema).register(z.globalRegistry, { id: 'DepartmentList' });

export const createDepartmentBodySchema = z
  .object({ name: z.string().trim().min(1).max(100) })
  .strict()
  .register(z.globalRegistry, { id: 'DepartmentCreateBody' });

export const updateDepartmentBodySchema = z
  .object({ name: z.string().trim().min(1).max(100), version: z.number().int().positive() })
  .strict()
  .register(z.globalRegistry, { id: 'DepartmentUpdateBody' });
