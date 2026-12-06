import { afterEach, describe, expect, test } from '@rstest/core';
import { clearToken, setToken } from '@/shared/api';
import { resetApp, stubApi } from '../../../tests/harness';
import { authLoader, loginLoader, loginRedirectTarget, movedTarget, overviewLoader, redirectTo, requireAction } from './guards';

afterEach(() => {
  resetApp();
  clearToken();
});

const args = (path: string) => ({ request: new Request(`http://localhost${path}`), params: {}, context: undefined }) as never;
// happy-dom drops the Location header of react-router's redirect(), so a test sees only that
// a redirect happened (302). Where it goes is pure and tested in loginRedirectTarget; the
// other targets are fixed paths ('/', '/admin/directories') checked in the browser.
const redirected = (response: unknown) => (response as Response | null)?.status === 302;

describe('loginRedirectTarget', () => {
  test('remembers the wanted page, query included', () => {
    expect(loginRedirectTarget(new URL('http://localhost/team?status=draft'))).toBe(
      '/login?next=' + encodeURIComponent('/team?status=draft'),
    );
  });

  test('has nothing to remember for the overview', () => {
    expect(loginRedirectTarget(new URL('http://localhost/'))).toBe('/login');
  });
});

describe('authLoader / loginLoader', () => {
  test('a signed-out visitor goes to /login with ?next=', () => {
    expect(redirected(authLoader(args('/metrics')))).toBe(true);
  });

  test('a signed-in visitor passes', () => {
    setToken('t');
    expect(authLoader(args('/metrics'))).toBeNull();
  });

  test('a signed-in visitor is sent away from /login, a signed-out one stays', () => {
    expect(loginLoader()).toBeNull();
    setToken('t');
    expect(redirected(loginLoader())).toBe(true);
  });
});

describe('requireAction', () => {
  test('opens for a granted action', async () => {
    setToken('t');
    stubApi({ 'GET /access/me': { body: { actions: ['review.score'] } } });
    expect(await requireAction('review.score')(args('/team/1'))).toBeNull();
  });

  test('redirects to / for an action that is not granted', async () => {
    setToken('t');
    stubApi({ 'GET /access/me': { body: { actions: ['review.self.write'] } } });
    expect(redirected(await requireAction('review.score')(args('/team/1')))).toBe(true);
  });

  test('a failed lookup is NOT permission', async () => {
    setToken('t');
    stubApi({ 'GET /access/me': { status: 500, body: { error: 'InternalError', code: 'internal', message: 'x', meta: {} } } });
    expect(redirected(await requireAction('review.score')(args('/team/1')))).toBe(true);
  });

  test('without a session it goes to /login', async () => {
    expect(redirected(await requireAction('review.score')(args('/team')))).toBe(true);
  });
});

describe('overviewLoader', () => {
  const me = (departmentId: string | null) => ({
    body: { id: 'u', email: 'a@b.c', displayName: 'A', role: 'employee', isAdmin: true, departmentId, department: null, jobTitle: null, currentPeriod: null },
  });

  test('someone outside any department who manages directories lands on them', async () => {
    setToken('t');
    stubApi({ 'GET /users/me': me(null), 'GET /access/me': { body: { actions: ['directory.manage'] } } });
    expect(redirected(await overviewLoader(args('/')))).toBe(true);
  });

  test('a department member stays on the overview', async () => {
    setToken('t');
    stubApi({ 'GET /users/me': me('d1'), 'GET /access/me': { body: { actions: ['period.read'] } } });
    expect(await overviewLoader(args('/'))).toBeNull();
  });
});

describe('redirectTo (a moved page)', () => {
  test('the old address leads to the new one and keeps its search params', () => {
    expect(movedTarget('/admin/metrics', new URL('http://localhost/metrics?metric=new'))).toBe('/admin/metrics?metric=new');
    expect(movedTarget('/admin/metrics', new URL('http://localhost/metrics'))).toBe('/admin/metrics');
  });

  test('the loader redirects', () => {
    expect(redirected(redirectTo('/admin/metrics')(args('/metrics?metric=m1')))).toBe(true);
  });
});
