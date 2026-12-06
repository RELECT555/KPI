import { afterEach, expect, test } from '@rstest/core';
import { cleanup, screen } from '@testing-library/react';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { ProfilePage } from './ProfilePage';

afterEach(() => {
  cleanup();
  resetApp();
});

const me = {
  id: 'u',
  email: 'm@kpi.local',
  displayName: 'Ирина Соколова',
  role: 'manager',
  isAdmin: false,
  departmentId: 'd',
  department: { id: 'd', name: 'Продуктовая разработка' },
  jobTitle: null,
  currentPeriod: null,
};

test('shows who the person is', async () => {
  await useRussian();
  stubApi({ 'GET /users/me': { body: me } });
  renderApp(<ProfilePage />);
  expect(await screen.findByText('Ирина Соколова')).toBeInTheDocument();
  expect(screen.getByText('m@kpi.local')).toBeInTheDocument();
  expect(screen.getByText('Продуктовая разработка')).toBeInTheDocument();
  expect(screen.getByText('Руководитель')).toBeInTheDocument();
});

test('an administrator outside a department says so', async () => {
  await useRussian();
  stubApi({ 'GET /users/me': { body: { ...me, departmentId: null, department: null, role: 'employee', isAdmin: true } } });
  renderApp(<ProfilePage />);
  expect(await screen.findByText('Вне подразделения')).toBeInTheDocument();
});
