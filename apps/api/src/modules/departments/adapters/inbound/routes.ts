import type { FastifyInstance, onRequestAsyncHookHandler } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { ResolveViewer } from '../../../../platform/auth/viewer.js';
import { idempotencyHeadersSchema, idParamSchema, unwrap } from '../../../../platform/http/route-kit.js';
import { hashRequest } from '../../../../platform/idempotency/index.js';
import { brand, type DepartmentId } from '../../../../shared/ids/index.js';
import type { makeCreateDepartment } from '../../application/create-department.js';
import type { makeGetMyDepartment } from '../../application/get-my-department.js';
import type { makeListDepartments } from '../../application/list-departments.js';
import type { makeUpdateDepartment } from '../../application/update-department.js';
import type { Department } from '../../domain/department.js';
import {
  createDepartmentBodySchema,
  departmentListSchema,
  departmentSchema,
  updateDepartmentBodySchema,
} from './departments.schemas.js';

export interface DepartmentRouteDeps {
  authenticate: onRequestAsyncHookHandler;
  resolveViewer: ResolveViewer;
  getMyDepartment: ReturnType<typeof makeGetMyDepartment>;
  listDepartments: ReturnType<typeof makeListDepartments>;
  createDepartment: ReturnType<typeof makeCreateDepartment>;
  updateDepartment: ReturnType<typeof makeUpdateDepartment>;
}

const toDto = (d: Department) => ({ id: d.id, name: d.name, version: d.version });

export function registerDepartmentRoutes(app: FastifyInstance, deps: DepartmentRouteDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  // onRequest, not preHandler: an anonymous caller is turned away before its
  // body is parsed (401, never a 422 that describes the schema).
  const auth = { onRequest: [deps.authenticate] };

  typed.get(
    '/departments/me',
    { schema: { operationId: 'departmentsMe', tags: ['departments'], response: { 200: departmentSchema } }, ...auth },
    async (req) => toDto(unwrap(await deps.getMyDepartment(await deps.resolveViewer(req)))),
  );

  typed.get(
    '/departments',
    { schema: { operationId: 'departmentsList', tags: ['departments'], response: { 200: departmentListSchema } }, ...auth },
    async (req) => unwrap(await deps.listDepartments(await deps.resolveViewer(req))).map(toDto),
  );

  typed.post(
    '/departments',
    {
      schema: {
        operationId: 'departmentsCreate',
        tags: ['departments'],
        headers: idempotencyHeadersSchema,
        body: createDepartmentBodySchema,
        response: { 201: departmentSchema },
      },
      ...auth,
    },
    async (req, reply) => {
      const created = unwrap(
        await deps.createDepartment(
          await deps.resolveViewer(req),
          req.body,
          { key: req.headers['idempotency-key'], requestHash: hashRequest(req.body) },
        ),
      );
      return reply.status(201).send(toDto(created));
    },
  );

  typed.patch(
    '/departments/:id',
    {
      schema: {
        operationId: 'departmentsUpdate',
        tags: ['departments'],
        params: idParamSchema,
        body: updateDepartmentBodySchema,
        response: { 200: departmentSchema },
      },
      ...auth,
    },
    async (req) =>
      toDto(unwrap(await deps.updateDepartment(await deps.resolveViewer(req), brand<DepartmentId>(req.params.id), req.body))),
  );
}
