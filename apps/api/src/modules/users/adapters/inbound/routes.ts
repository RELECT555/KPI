import type { FastifyInstance, onRequestAsyncHookHandler, preHandlerAsyncHookHandler } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { DEACTIVATED_CODE, requireViewer, type ProviderRegistry } from '../../../../platform/auth/index.js';
import { unauthorized } from '../../../../platform/http/transport-error.js';
import { unwrap } from '../../../../platform/http/route-kit.js';
import { ForbiddenError } from '../../../../shared/errors/index.js';
import type { makeGetMe } from '../../application/get-me.js';
import type { makeLogIn } from '../../application/log-in.js';
import type { makeSignOut } from '../../application/sign-out.js';
import {
  authProvidersResponseSchema,
  loginBodySchema,
  logoutQuerySchema,
  sessionSchema,
  userMeSchema,
} from './users.schemas.js';

export interface UserRouteDeps {
  authenticate: onRequestAsyncHookHandler;
  limitLogin: preHandlerAsyncHookHandler;
  providers: ProviderRegistry;
  logIn: ReturnType<typeof makeLogIn>;
  signOut: ReturnType<typeof makeSignOut>;
  getMe: ReturnType<typeof makeGetMe>;
}

// Routes are thin: parse -> ONE use-case -> map the Result.
export function registerUserRoutes(app: FastifyInstance, deps: UserRouteDeps): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  // onRequest, not preHandler: an anonymous caller is turned away before its
  // body is parsed or validated (401, never a 422 that describes the schema).
  const auth = { onRequest: [deps.authenticate] };

  // PUBLIC: the login screen needs it before anyone is signed in.
  typed.get(
    '/auth/providers',
    {
      schema: {
        operationId: 'authProviders',
        tags: ['users'],
        security: [],
        response: { 200: authProvidersResponseSchema },
      },
    },
    async () => deps.providers.list().map((p) => p.id),
  );

  // PUBLIC: it is how a session starts. Rate-limited per email and address.
  typed.post(
    '/auth/login',
    {
      schema: {
        operationId: 'authLogin',
        tags: ['users'],
        security: [],
        body: loginBodySchema,
        response: { 200: sessionSchema },
      },
      preHandler: [deps.limitLogin],
    },
    async (req) => {
      const res = await deps.logIn({ provider: 'local', ...req.body });
      if (!res.ok) {
        // Same answer for an unknown email and a wrong password.
        if (res.error === 'invalid_credentials') throw unauthorized('auth.invalid_credentials');
        throw new ForbiddenError('Account is deactivated', {}, DEACTIVATED_CODE);
      }
      return { token: res.value.token, expiresAt: res.value.expiresAt.toISOString() };
    },
  );

  typed.post(
    '/auth/logout',
    {
      schema: {
        operationId: 'authLogout',
        tags: ['users'],
        querystring: logoutQuerySchema,
        response: { 204: z.null().describe('Signed out') },
      },
      ...auth,
    },
    async (req, reply) => {
      await deps.signOut(requireViewer(req).id, { everywhere: req.query.all === 'true' });
      return reply.status(204).send(null);
    },
  );

  typed.get(
    '/users/me',
    { schema: { operationId: 'usersMe', tags: ['users'], response: { 200: userMeSchema } }, ...auth },
    async (req) => {
      const me = unwrap(await deps.getMe(requireViewer(req).id));
      return {
        id: me.user.id,
        email: me.user.email,
        displayName: me.user.displayName,
        role: me.user.role,
        isAdmin: me.user.isAdmin,
        departmentId: me.user.departmentId,
        department: me.department,
        jobTitle: me.jobTitle,
        currentPeriod: me.currentPeriod,
      };
    },
  );
}
