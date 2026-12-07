import type { FastifyInstance, onRequestAsyncHookHandler } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { ResolveViewer } from '../../../../platform/auth/viewer.js';
import { idempotencyHeadersSchema, idParamSchema, unwrap } from '../../../../platform/http/route-kit.js';
import { hashRequest } from '../../../../platform/idempotency/index.js';
import { brand, type DepartmentId, type JobTitleId, type UserId } from '../../../../shared/ids/index.js';
import type { makeCreateUser } from '../../application/create-user.js';
import type { makeListUsers } from '../../application/list-users.js';
import type { makeResetUserPassword } from '../../application/reset-user-password.js';
import type { makeSetJobTitle } from '../../application/set-job-title.js';
import type { makeUpdateUser } from '../../application/update-user.js';
import { accountStatus, type User } from '../../domain/user.js';
import {
  createUserBodySchema,
  listUsersQuerySchema,
  passwordResetSchema,
  setJobTitleBodySchema,
  setJobTitleQuerySchema,
  updateUserBodySchema,
  rosterMemberListSchema,
  userCreatedSchema,
  userSchema,
} from './account.schemas.js';

export interface AccountRouteDeps {
  authenticate: onRequestAsyncHookHandler;
  resolveViewer: ResolveViewer;
  listUsers: ReturnType<typeof makeListUsers>;
  createUser: ReturnType<typeof makeCreateUser>;
  updateUser: ReturnType<typeof makeUpdateUser>;
  resetUserPassword: ReturnType<typeof makeResetUserPassword>;
  setJobTitle: ReturnType<typeof makeSetJobTitle>;
}

// No password, hash, token or session epoch ever leaves in a user DTO.
export const toDto = (u: User) => ({
  id: u.id,
  email: u.email,
  displayName: u.displayName,
  role: u.role,
  isAdmin: u.isAdmin,
  departmentId: u.departmentId,
  jobTitleId: u.jobTitleId,
  status: accountStatus(u),
  version: u.version,
});

const asDepartment = (id: string | null | undefined) => (id === undefined || id === null ? id : brand<DepartmentId>(id));
const asJobTitle = (id: string | null | undefined) => (id === undefined || id === null ? id : brand<JobTitleId>(id));

export function registerAccountRoutes(app: FastifyInstance, deps: AccountRouteDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  // onRequest, not preHandler: an anonymous caller is turned away before its
  // body is parsed (401, never a 422 that describes the schema).
  const auth = { onRequest: [deps.authenticate] };

  typed.get(
    '/users',
    {
      schema: { operationId: 'usersList', tags: ['users'], querystring: listUsersQuerySchema, response: { 200: rosterMemberListSchema } },
      ...auth,
    },
    async (req) =>
      unwrap(await deps.listUsers(await deps.resolveViewer(req), req.query)).map(({ user, avatar }) => ({ ...toDto(user), avatar })),
  );

  typed.post(
    '/users',
    {
      schema: {
        operationId: 'usersCreate',
        tags: ['users'],
        headers: idempotencyHeadersSchema,
        body: createUserBodySchema,
        response: { 201: userCreatedSchema },
      },
      ...auth,
    },
    async (req, reply) => {
      const { departmentId, jobTitleId, ...rest } = req.body;
      const created = unwrap(
        await deps.createUser(
          await deps.resolveViewer(req),
          { ...rest, departmentId: departmentId === null ? null : brand<DepartmentId>(departmentId), jobTitleId: asJobTitle(jobTitleId) ?? null },
          { key: req.headers['idempotency-key'], requestHash: hashRequest(req.body) },
        ),
      );
      return reply.status(201).send({ user: toDto(created.user), oneTimePassword: created.oneTimePassword });
    },
  );

  typed.patch(
    '/users/:id',
    {
      schema: {
        operationId: 'usersUpdate',
        tags: ['users'],
        params: idParamSchema,
        body: updateUserBodySchema,
        response: { 200: userSchema },
      },
      ...auth,
    },
    async (req) => {
      const { departmentId, jobTitleId, ...rest } = req.body;
      return toDto(
        unwrap(
          await deps.updateUser(await deps.resolveViewer(req), brand<UserId>(req.params.id), {
            ...rest,
            departmentId: asDepartment(departmentId),
            jobTitleId: asJobTitle(jobTitleId),
          }),
        ),
      );
    },
  );

  typed.post(
    '/users/:id/password-reset',
    {
      schema: {
        operationId: 'usersPasswordReset',
        tags: ['users'],
        headers: idempotencyHeadersSchema,
        params: idParamSchema,
        response: { 200: passwordResetSchema },
      },
      ...auth,
    },
    async (req) =>
      unwrap(
        await deps.resetUserPassword(await deps.resolveViewer(req), brand<UserId>(req.params.id), {
          key: req.headers['idempotency-key'],
          // The path is part of what the key vouches for: the same key for another user is a different request.
          requestHash: hashRequest({ userId: req.params.id }),
        }),
      ),
  );

  typed.put(
    '/users/:id/job-title',
    {
      schema: {
        operationId: 'usersJobTitleSet',
        tags: ['users'],
        params: idParamSchema,
        querystring: setJobTitleQuerySchema,
        body: setJobTitleBodySchema,
        response: { 200: userSchema },
      },
      ...auth,
    },
    async (req) =>
      toDto(
        unwrap(
          await deps.setJobTitle(await deps.resolveViewer(req), brand<UserId>(req.params.id), {
            jobTitleId: brand<JobTitleId>(req.body.jobTitleId),
            version: req.body.version,
            confirmReset: req.query.confirmReset === 'true',
          }),
        ),
      ),
  );
}
