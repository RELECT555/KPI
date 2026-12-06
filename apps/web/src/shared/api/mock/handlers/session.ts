import { currentPeriodOf, department, jobTitleById, userByEmail, type MockUser } from '../fixtures';
import { actionsOf, fail, mockToken, ok, withViewer } from '../http';
import type { MockHandlers } from '../types';

// Session of the mock: any non-empty password signs in a known user.

const SESSION_MS = 8 * 60 * 60 * 1000;

function profile(user: MockUser) {
  const period = currentPeriodOf(user.departmentId);
  const jobTitle = jobTitleById(user.jobTitleId);
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    isAdmin: user.isAdmin,
    departmentId: user.departmentId,
    department: user.departmentId === null ? null : department,
    jobTitle: jobTitle ?? null,
    currentPeriod: period
      ? {
          id: period.id,
          year: period.year,
          quarter: period.quarter,
          title: period.title,
          status: period.status,
          deadline: period.deadline,
        }
      : null,
  };
}

export const handlers: MockHandlers = {
  'GET /auth/providers': ok(['local']),

  'POST /auth/login': (_request, { body }) => {
    const { email, password } = (body ?? {}) as { email?: unknown; password?: unknown };
    const user = typeof email === 'string' ? userByEmail(email) : undefined;
    if (!user || typeof password !== 'string' || password.length === 0) {
      return fail(401, 'Unauthorized', 'auth.invalid_credentials');
    }
    if (user.disabled) return fail(403, 'Forbidden', 'auth.account_disabled');
    return ok({ token: mockToken(user), expiresAt: new Date(Date.now() + SESSION_MS).toISOString(), user: profile(user) });
  },

  'POST /auth/logout': withViewer(() => ({ status: 204 })),

  'GET /users/me': withViewer((viewer) => ok(profile(viewer))),

  'GET /access/me': withViewer((viewer) => ok({ actions: actionsOf(viewer) })),
};
