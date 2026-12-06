import { afterEach, expect, test } from '@rstest/core';
import { cleanup, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { renderApp, resetApp, stubApi, useRussian } from '../../../../tests/harness';
import { AppShell } from './AppShell';

afterEach(() => {
  cleanup();
  resetApp();
});

const me = {
  id: 'u',
  email: 'a@kpi.local',
  displayName: 'Ирина Соколова',
  role: 'manager',
  isAdmin: false,
  departmentId: 'd',
  department: { id: 'd', name: 'Отдел' },
  jobTitle: null,
  currentPeriod: null,
};

function shellWith(actions: string[]) {
  stubApi({ 'GET /access/me': { body: { actions } }, 'GET /users/me': { body: me } });
  return renderApp(
    <MemoryRouter>
      <AppShell>
        <p>страница</p>
      </AppShell>
    </MemoryRouter>,
  );
}

// The sidebar and the mobile sheet share one list; the sheet is closed here.
const navLinks = () => screen.getAllByRole('navigation')[0]?.querySelectorAll('a') ?? [];

test('shows only the sections the viewer has actions for', async () => {
  await useRussian();
  shellWith(['period.read', 'results.read.department', 'directory.manage']);
  expect(await screen.findByRole('link', { name: 'Команда' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Обзор' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Справочники' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Самооценка' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Мой результат' })).toBeNull();
});

test('an employee gets self-assessment and the result, not the team', async () => {
  await useRussian();
  shellWith(['period.read', 'review.self.write', 'results.read.own']);
  expect(await screen.findByRole('link', { name: 'Самооценка' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Мой результат' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Команда' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Справочники' })).toBeNull();
});

test('without any action the navigation is empty, not disabled', async () => {
  await useRussian();
  shellWith([]);
  await screen.findByText('страница');
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(navLinks().length).toBe(0);
});

test('the page is inside the main landmark', async () => {
  await useRussian();
  shellWith(['period.read']);
  const main = await screen.findByRole('main');
  expect(main).toHaveTextContent('страница');
});
