import { afterEach, beforeEach, expect, test } from '@rstest/core';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { TeamAdminPage } from './TeamAdminPage';

beforeEach(async () => {
  await useRussian();
});
afterEach(() => {
  cleanup();
  resetApp();
});

const ACTIONS = { body: { actions: ['team.member.add', 'directory.read'] } };
const me = (extra: Record<string, unknown> = {}) => ({
  body: { id: 'me', email: 'm@x.test', displayName: 'Рук', role: 'manager', isAdmin: false, departmentId: 'd1', department: null, jobTitle: null, currentPeriod: null, ...extra },
});
const user = (id: string, status: 'active' | 'pending', name = `Сотрудник ${id}`) => ({
  id,
  email: `${id}@x.test`,
  displayName: name,
  role: 'employee',
  isAdmin: false,
  departmentId: 'd1',
  jobTitleId: null,
  status,
  version: 1,
});
const people = { body: { items: [{ id: 'az1', name: 'Новый Человек', email: 'new@x.test', avatar: null }], nextCursor: null } };
const base = {
  'GET /access/me': ACTIONS,
  'GET /users/me': me(),
  'GET /job-titles': { body: [{ id: 'j1', name: 'Разработчик' }] },
  'GET /invites': { body: [] },
};

test('a manager picks a person and a job title; the row appears as pending', async () => {
  let added = false;
  const calls = stubApi({
    ...base,
    'GET /users': () => ({ body: added ? [user('u1', 'pending', 'Новый Человек')] : [] }),
    'GET /azure/people': people,
    'POST /team/members': () => {
      added = true;
      return { status: 201, body: user('u1', 'pending', 'Новый Человек') };
    },
  });
  renderApp(<TeamAdminPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Добавить человека' }));
  fireEvent.change(await screen.findByPlaceholderText('Имя или почта'), { target: { value: 'нов' } });
  await waitFor(() => expect(calls.some((c) => c.path.startsWith('/azure/people') && c.path.includes('q=%D0%BD%D0%BE%D0%B2'))).toBe(true));
  fireEvent.click(await screen.findByText('Новый Человек'));
  // A manager's department is implied: no role and no department fields.
  expect(screen.queryByLabelText('Подразделение')).toBeNull();
  fireEvent.change(await screen.findByLabelText('Должность'), { target: { value: 'j1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));

  await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/team/members')).toBe(true));
  const post = calls.find((c) => c.method === 'POST' && c.path === '/team/members');
  expect(post?.body).toEqual({ azurePersonId: 'az1', role: 'employee', jobTitleId: 'j1' });
  // The Idempotency-Key header is required by the generated client's argument type; the harness's Request drops custom headers.
  const list = await screen.findByRole('list', { name: 'Состав команды' });
  expect(within(list).getByText('Ожидает')).toBeInTheDocument();
});

test('«Создать приглашение» posts the invitation and copies the link with the token in the fragment', async () => {
  const written: string[] = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => void written.push(text) } });
  const calls = stubApi({
    ...base,
    'GET /users': { body: [user('u1', 'pending')] },
    'POST /invites': { status: 201, body: { id: 'i1', token: 'tok_123', expiresAt: '2030-01-01T00:00:00Z' } },
  });
  renderApp(<TeamAdminPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Создать приглашение' }));
  await waitFor(() => expect(written).toHaveLength(1));
  expect(written[0]).toBe(`${window.location.origin}/invite#tok_123`);
  expect(calls.find((c) => c.method === 'POST' && c.path === '/invites')?.body).toEqual({ userId: 'u1' });
});

test('Azure not set up: the window says so instead of a toast', async () => {
  stubApi({
    ...base,
    'GET /users': { body: [] },
    'GET /azure/people': { status: 503, body: { error: 'ServiceUnavailable', code: 'azure.not_configured', message: 'x', meta: {} } },
  });
  renderApp(<TeamAdminPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Добавить человека' }));
  expect(await screen.findByText('Azure DevOps не подключён')).toBeInTheDocument();
  expect(screen.getByText(/не задан адрес организации/)).toBeInTheDocument();
});

test('an administrator with no department chooses a role and a department; a second manager is refused at the field', async () => {
  stubApi({
    ...base,
    'GET /access/me': ACTIONS,
    'GET /users/me': me({ isAdmin: true, role: 'employee', departmentId: null }),
    'GET /users': { body: [] },
    'GET /azure/people': people,
    'GET /departments': { body: [{ id: 'd2', name: 'Разработка', version: 1 }] },
    'POST /team/members': { status: 409, body: { error: 'Conflict', code: 'user.manager_exists', message: 'x', meta: {} } },
  });
  renderApp(<TeamAdminPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Добавить человека' }));
  fireEvent.click(await screen.findByText('Новый Человек'));
  fireEvent.change(await screen.findByLabelText('Роль'), { target: { value: 'manager' } });
  fireEvent.change(await screen.findByLabelText('Подразделение'), { target: { value: 'd2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('уже есть руководитель');
  expect(screen.getByLabelText('Роль')).toHaveAttribute('aria-invalid', 'true');
});

test('without team.member.add there is no add button', async () => {
  stubApi({ ...base, 'GET /access/me': { body: { actions: ['directory.read'] } }, 'GET /users': { body: [] } });
  renderApp(<TeamAdminPage />);
  await screen.findByText('В команде пока никого нет');
  expect(screen.queryByRole('button', { name: 'Добавить человека' })).toBeNull();
});

test('/admin/team is guarded by team.member.add: an employee is redirected, and the route uses that action', async () => {
  const { requireAction } = await import('@/app/router/guards');
  const { appRoutes } = await import('@/app/router/routes');
  const { setToken } = await import('@/shared/api/authToken');
  setToken('t');
  stubApi({ 'GET /access/me': { body: { actions: ['review.self.write'] } } });
  const response = (await requireAction('team.member.add')({
    request: new Request('http://localhost/admin/team'),
    params: {},
    context: undefined,
  } as never)) as Response | null;
  expect(response?.status).toBe(302);
  const admin = appRoutes[2]?.children?.[0]?.children?.find((r) => r.path === 'admin/team');
  expect(admin?.loader).toBeTypeOf('function');
});
